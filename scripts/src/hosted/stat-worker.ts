import { createHash } from "node:crypto";
import { getFunctionName, type FunctionReference } from "convex/server";
import {
  callServerMutation,
  callServerQuery,
  withConvexCaller,
  type ConvexCaller,
} from "../integrations/data/convex-store";
import { useTemporaryLocalData } from "../integrations/data/local-data";
import { fetchDailyGameStatus } from "../integrations/nhl/daily-game-status";
import { nightlyNhlClient } from "../integrations/nhl/nightly-season-refresh";
import { refreshNightlySeason } from "../integrations/nhl/refresh-nightly-season";
import { fetchPublicYahooRoster } from "../integrations/yahoo/public-roster";
import { embedRuntimeSources } from "../domains/ranking/runtime-source";
import { runDueWeeklyRollovers } from "../domains/yahoo/run-due-rollovers";
import { nextStatCycleAt, runStatCycle } from "../domains/yahoo/stat-cycle";
import {
  syncDailyRosters,
  type DailyRosterSyncOptions,
  type SupersededBackup,
} from "../domains/yahoo/sync-daily-rosters";
import {
  planYahooSyncCycle,
  shiftYahooDate,
} from "../domains/yahoo/sync-cycle";
import { allScoringGamesFinished } from "../domains/yahoo/weekly-rollover";
import type {
  rehearseStatStage as RehearseStatStage,
  runHostedStatCycle as RunHostedStatCycle,
  StatCheckpoint,
  StatSeason,
  StatStage,
  StatStageResult,
} from "./stat-worker.mjs";
import runtimeSources from "./runtime-sources.json";

embedRuntimeSources(runtimeSources);
useTemporaryLocalData();

/** Reads through to Convex but counts every write instead of sending it. */
export function countingCaller(caller: { query: unknown; mutation: unknown }) {
  const counts = new Map<string, number>();
  const mutation = async (
    reference: FunctionReference<"mutation">,
    args: { table?: unknown; rows?: unknown; apply?: unknown },
  ) => {
    // The server itself promises that an explicit `apply: false` never writes.
    if (args.apply === false)
      return (caller.mutation as ConvexCaller["mutation"])(reference, args);
    const rows = Array.isArray(args.rows) ? args.rows.length : 1;
    const name = getFunctionName(reference);
    const write =
      typeof args.table === "string" ? `${name} ${args.table}` : name;
    counts.set(write, (counts.get(write) ?? 0) + rows);
    return { updated: rows, inserted: 0, deleted: 0 };
  };
  return {
    caller: { query: caller.query, mutation } as unknown as ConvexCaller,
    changes: () => [...counts].map(([write, rows]) => ({ write, rows })),
  };
}

function torontoNow(now: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((row) => row.type === type)!.value;
  return {
    today: `${part("year")}-${part("month")}-${part("day")}`,
    hour: Number(part("hour")),
  };
}

type StageContext = {
  season: StatSeason;
  checkpoint: StatCheckpoint;
  now: number;
  apply: boolean;
  backup: (name: string, text: string) => Promise<void>;
};

/** These stages never read back their writes, so practice can count them. */
const COUNTED: StatStage[] = ["NHL stats", "season totals", "open weeks"];

async function runStage(stage: StatStage, date: string, context: StageContext) {
  const { season, checkpoint, now } = context;
  const { seasonId, leagueId } = season;
  const { today, hour } = torontoNow(now);
  const apply = context.apply || COUNTED.includes(stage);
  const sync = (options: Partial<DailyRosterSyncOptions>) =>
    syncDailyRosters(
      {
        target: "production",
        leagueId,
        seasonId,
        today,
        date,
        apply,
        summary: true,
        aggregateMode: "frequent",
        ...options,
      },
      {
        fetchRoster: fetchPublicYahooRoster,
        backup: async (input: SupersededBackup) => {
          const text = JSON.stringify({
            version: 1,
            reason: input.playerWeeks
              ? "Empty player weeks after a confirmed Yahoo roster change"
              : "Superseded by confirmed dated Yahoo league roster",
            ...(input.playerWeeks ? { table: "playerWeekStatLines" } : {}),
            capturedAt: new Date().toISOString(),
            ...input.scope,
            rows: input.rows,
            replacementRoster: input.replacementRoster,
          });
          await context.backup(
            `${input.playerWeeks ? "weeks" : "days"} ${input.scope.date}`,
            text,
          );
          return { sha256: createHash("sha256").update(text).digest("hex") };
        },
      },
    );
  switch (stage) {
    case "weekly rollover":
      return runDueWeeklyRollovers({
        seasonId,
        today,
        provisional: hour < 12,
        apply,
        reconciledThrough: shiftYahooDate(today, -1),
        morningRecheckOn: checkpoint.morningRecheckOn ?? "pending",
        lockedRosterDates: checkpoint.lockedRosterDates ?? [],
      });
    case "current rosters":
      return sync({ currentRosters: true, aggregate: true });
    case "NHL stats":
      return sync({ nhlOnly: true });
    case "season totals":
      return sync({ seasonPeriodsOnly: true });
    case "past lineups":
      return sync({ syncNhl: true, aggregate: true });
    case "open weeks":
      return sync({ refreshOpenWeeks: true, correctionWeekLimit: 2 });
    case "NHL season stats": {
      const status = await refreshNightlySeason({
        client: nightlyNhlClient({
          query: callServerQuery,
          mutation: callServerMutation,
        }),
        seasonId,
        date,
        apply,
      });
      if (status === "deferred")
        throw new Error("The NHL has not published final season reports yet.");
      return status;
    }
  }
}

/** Runs one stage and describes it. The error stays available to rethrow. */
async function measured(
  stage: StatStage,
  date: string,
  caller: ConvexCaller,
  context: StageContext,
): Promise<{ result: StatStageResult; error?: unknown }> {
  const started = Date.now();
  const counting = context.apply ? undefined : countingCaller(caller);
  let failure: { error: unknown } | undefined;
  try {
    await withConvexCaller(counting?.caller ?? caller, () =>
      runStage(stage, date, context),
    );
  } catch (error) {
    failure = { error };
  }
  const { error } = failure ?? {};
  return {
    error,
    result: {
      stage,
      date,
      ms: Date.now() - started,
      memoryMb: Math.round(process.memoryUsage().rss / 1e6),
      ...(failure
        ? { error: error instanceof Error ? error.message : "Stage failed." }
        : {}),
      ...(counting ? { changes: counting.changes() } : {}),
    },
  };
}

export const rehearseStatStage: typeof RehearseStatStage = async (input) =>
  (
    await measured(
      input.stage,
      input.date,
      input.caller as unknown as ConvexCaller,
      {
        ...input,
        now: Date.now(),
        apply: false,
        backup: async () => undefined,
      },
    )
  ).result;

export const runHostedStatCycle: typeof RunHostedStatCycle = async (input) => {
  const { season, now } = input;
  const caller = input.caller as unknown as ConvexCaller;
  let checkpoint = input.checkpoint;
  const { today } = torontoNow(now);
  const yesterday = shiftYahooDate(today, -1);
  const nightlyTarget =
    yesterday < season.nhlEndDate ? yesterday : season.nhlEndDate;
  const inSeason =
    season.startDate <= today && today <= shiftYahooDate(season.nhlEndDate, 2);
  const failures: string[] = [];
  let schedule: Pick<
    Parameters<typeof planYahooSyncCycle>[0],
    "games" | "previousGames" | "nightlyGames"
  > = {};
  let startsAt: number[] = [];
  if (inSeason) {
    try {
      const games = await fetchDailyGameStatus(today);
      const previousGames = await fetchDailyGameStatus(yesterday);
      schedule = {
        games,
        previousGames,
        nightlyGames:
          nightlyTarget === yesterday
            ? undefined
            : await fetchDailyGameStatus(nightlyTarget),
      };
      startsAt = [...games, ...previousGames]
        .filter(
          (game) =>
            !["PPD", "CNCL"].includes(game.gameScheduleState) &&
            !["LIVE", "CRIT", "FINAL", "OFF"].includes(game.gameState),
        )
        .flatMap((game) => game.startsAt ?? []);
    } catch (error) {
      // Work that does not need game states still runs, and this retries soon.
      failures.push(
        error instanceof Error ? error.message : "NHL schedule unavailable.",
      );
    }
  }
  const plan = planYahooSyncCycle({
    ...season,
    now: new Date(now),
    checkpoint,
    ...schedule,
  });
  const stages: StatStageResult[] = [];
  let complete = true;
  if (inSeason && plan.windowOpen) {
    const cycle = await runStatCycle(
      { ...season, now, plan, checkpoint },
      {
        run: async (stage, date) => {
          const { result, error } = await measured(stage, date, caller, {
            season,
            checkpoint,
            now,
            apply: input.apply,
            backup: input.backup,
          });
          stages.push(result);
          if (result.error) throw error;
        },
        gamesFinished: async (date) =>
          allScoringGamesFinished(await fetchDailyGameStatus(date)),
        save: async (next) => {
          checkpoint = next;
          await input.save(next);
        },
        log: (text) => console.log(text),
        outOfTime: () => Date.now() > input.deadline,
      },
    );
    failures.push(...cycle.failures);
    complete = cycle.complete;
  }
  return {
    liveGames: plan.liveGames,
    complete,
    failures,
    stages,
    nextAt: nextStatCycleAt({
      now: Date.now(),
      liveGames: plan.liveGames,
      complete,
      failures: failures.length ? input.priorFailures + 1 : 0,
      startsAt,
      retryAt: checkpoint.nightlyRetry?.retryAt,
    }),
  };
};
