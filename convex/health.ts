import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type {
  HealthDay,
  HealthOverview,
  HealthReport,
  StoredLine,
  StoredTeamDay,
  UsageReport,
} from "../src/lib/types/app-health";
import { leagueDay } from "../src/lib/utils/core/league-day";
import {
  compareDay,
  dataIssues,
  HEALTH_STATS,
  isStartingSpot,
  parseBoxScore,
  parseScoreboard,
  rosterCapacity,
  rosterGrid,
  standingsDifferences,
  statNumber,
} from "../src/lib/utils/features/health-checks";
import {
  dayStart,
  errorSummary,
  hourStart,
  mergeCrons,
  mergeUsage,
  parseBilledUsage,
  summarizeExecutions,
  usageReport,
} from "../src/lib/utils/features/health-usage";
import { addDays, previousDay } from "../src/lib/utils/features/roster-tenure";
import {
  billedUsage,
  cronRun,
  healthDay,
  healthReport,
  usageWindow,
  workerStatus,
} from "./lib/appHealth";
import { requireCommissioner, requireServerSecret } from "./lib/auth";
import { scheduleAfter } from "./lib/scheduling";
import { utcTimestampToDateKey } from "./lib/timestamps";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A check that has run this long was stopped by the platform. */
const CHECK_TIMEOUT_MS = 10 * MINUTE;
const GRID_DAYS = 14;
const DEEP_DAYS = 5;
/** Recent days whose problems stay open until they are fixed. */
const ISSUE_DAYS = 14;
const MAX_CHECK_DAYS = 8;
const NHL_API = "https://api-web.nhle.com/v1";

const latestCheck = (db: QueryCtx["db"]) => db.query("healthChecks").first();
const collectorState = (db: QueryCtx["db"]) =>
  db.query("healthCollector").first();
const pick = (row: Record<string, unknown>) =>
  Object.fromEntries(HEALTH_STATS.map((stat) => [stat, statNumber(row[stat])]));
const updatedAt = (row: { updatedAt?: unknown }) =>
  typeof row.updatedAt === "number" ? row.updatedAt : 0;

// Data checks

async function storedDay(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  date: string,
) {
  const [players, teams] = await Promise.all([
    db
      .query("playerDayStatLines")
      .withIndex("by_seasonId_date", (q) =>
        q.eq("seasonId", seasonId).eq("date", date),
      )
      .take(1000),
    db
      .query("teamDayStatLines")
      .withIndex("by_seasonId_date", (q) =>
        q.eq("seasonId", seasonId).eq("date", date),
      )
      .take(100),
  ]);
  return { date, players, teams };
}

/** Everything one check reads from the database, reduced to what it compares. */
export const checkSource = internalQuery({
  args: { deep: v.boolean() },
  handler: async (ctx, { deep }) => {
    const today = leagueDay();
    const season = (await ctx.db.query("seasons").collect()).find(
      (row) =>
        !row.nhlOnly &&
        (utcTimestampToDateKey(row.startDate) ?? "9") <= today &&
        // The last days of a season still settle after it ends.
        addDays(utcTimestampToDateKey(row.endDate) ?? "1970-01-01", 2) >= today,
    );
    if (!season) return null;
    const seasonId = season._id;
    const [weekRows, teams, progress, tenures, prior, recent] =
      await Promise.all([
        ctx.db
          .query("weeks")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
          .collect(),
        ctx.db
          .query("teams")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
          .collect(),
        ctx.db
          .query("rosterTenureProgress")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
          .unique(),
        ctx.db
          .query("rosterTenures")
          .withIndex("by_seasonId_teamId", (q) => q.eq("seasonId", seasonId))
          .collect(),
        latestCheck(ctx.db),
        recentDays(ctx.db, today),
      ]);
    const weeks = weekRows.map((week) => ({
      id: week._id,
      number: week.weekNum,
      type: week.weekType,
      start: utcTimestampToDateKey(week.startDate) ?? "",
      end: utcTimestampToDateKey(week.endDate) ?? "",
      playoffs: week.isPlayoffs,
      closed: week.weeklyRefreshCompletedAt !== undefined,
    }));
    const weekOf = (date: string) =>
      weeks.find((week) => week.start <= date && date <= week.end);
    const scored = (date: string) => weekOf(date) !== undefined;

    // A day with an open problem is rechecked until it clears.
    const dates = [
      ...Array.from({ length: deep ? DEEP_DAYS : 2 }, (_, i) =>
        addDays(today, -i),
      ),
      ...(deep
        ? recent
            .filter(
              (day) => !day.closed && (day.differing || day.totals.length),
            )
            .map((day) => day.date)
        : []),
    ].filter((date, index, all) => scored(date) && all.indexOf(date) === index);
    const stored = await Promise.all(
      dates
        .slice(0, MAX_CHECK_DAYS)
        .map((date) => storedDay(ctx.db, seasonId, date)),
    );
    const playerIds = new Set(
      stored.flatMap((day) => day.players.map((row) => row.playerId)),
    );
    const players = new Map(
      (await Promise.all([...playerIds].map((id) => ctx.db.get(id)))).flatMap(
        (row) => (row ? [[row._id, row] as const] : []),
      ),
    );
    const days = stored.map(({ date, players: rows, teams: totals }) => ({
      date,
      closed: weekOf(date)?.closed ?? false,
      rows: rows.map((row): StoredLine => {
        const player = players.get(row.playerId);
        const played = (statNumber(row.GP) ?? 0) >= 1;
        return {
          playerId: row.playerId,
          name: player?.fullName ?? "Unknown player",
          nhlId: player?.nhlApiId ? String(player.nhlApiId) : null,
          teamId: row.gshlTeamId,
          goalie: row.posGroup === "G",
          played,
          starter: played && isStartingSpot(row.dailyPos),
          updatedAt: updatedAt(row),
          stats: pick(row),
        };
      }),
      teams: totals.map(
        (row): StoredTeamDay => ({
          teamId: row.gshlTeamId,
          updatedAt: updatedAt(row),
          stats: pick(row),
        }),
      ),
    }));

    const gridDates = Array.from({ length: GRID_DAYS }, (_, i) =>
      addDays(today, i - GRID_DAYS + 1),
    );
    const bracketWeeks = weekRows.filter((week) => {
      const start = utcTimestampToDateKey(week.startDate) ?? "";
      const end = utcTimestampToDateKey(week.endDate) ?? "";
      return week.isPlayoffs && end >= gridDates[0]! && start <= today;
    });
    const playoffTeams = new Map(
      await Promise.all(
        bracketWeeks.map(async (week) => {
          const games = await ctx.db
            .query("matchups")
            .withIndex("by_seasonId_weekId", (q) =>
              q.eq("seasonId", seasonId).eq("weekId", week._id),
            )
            .collect();
          return [
            week._id,
            new Set<string>(
              games.flatMap((game) => [game.homeTeamId, game.awayTeamId]),
            ),
          ] as const;
        }),
      ),
    );
    const franchises = await Promise.all(
      teams.map((team) => ctx.db.get(team.franchiseId)),
    );
    const rosters = rosterGrid({
      dates: gridDates,
      capacity: rosterCapacity(season.rosterSpots),
      teams: teams.map((team, index) => ({
        id: team._id,
        name: franchises[index]?.name ?? "Unknown team",
      })),
      weeks,
      playoffTeams,
      tenures: tenures.map((row) => ({
        teamId: row.teamId,
        runs: row.players.map((player) => player.runs),
      })),
      through: progress?.through ?? "",
      counted: new Map(
        days.map((day) => {
          const counts = new Map<string, number>();
          for (const row of day.rows)
            counts.set(row.teamId, (counts.get(row.teamId) ?? 0) + 1);
          return [day.date, counts];
        }),
      ),
      pendingDate: today,
    });

    const results = deep
      ? await seasonResults(ctx.db, season, weeks, teams, rosters.teams, today)
      : {
          standings: prior?.report?.standings ?? null,
          unscored: prior?.report?.unscored ?? [],
        };
    const [nhlTotals, news] = await Promise.all([
      ctx.db
        .query("nhlTeamSeasonStatLines")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
        .first(),
      ctx.db
        .query("playerNews")
        .withIndex("by_publishedAt")
        .order("desc")
        .first(),
    ]);
    const report: HealthReport = {
      season: season.name,
      seasonId,
      rosters,
      ...results,
      sources: [
        {
          key: "nhl-totals",
          label: "NHL season stats",
          at: nhlTotals?.sourceFetchedAt ?? null,
          maxAgeHours: 32,
        },
        {
          key: "roster-history",
          label: "Roster history",
          // Covers that whole day, so it is current until the next one ends.
          at: progress ? Date.parse(progress.through) + DAY : null,
          maxAgeHours: 48,
        },
        {
          key: "player-news",
          label: "Player news",
          at: news?.publishedAt ?? null,
          maxAgeHours: 48,
        },
      ],
      nhlMs: null,
    };
    return { today, categories: season.categories, days, report };
  },
});

async function seasonResults(
  db: QueryCtx["db"],
  season: Doc<"seasons">,
  weeks: { id: string; number: string | number; type: string; end: string }[],
  teams: Doc<"teams">[],
  names: { id: string; name: string }[],
  today: string,
): Promise<Pick<HealthReport, "standings" | "unscored">> {
  const [matchups, ...lines] = await Promise.all([
    db
      .query("matchups")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ...teams.map((team) =>
      db
        .query("teamSeasonStatLines")
        .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
          q
            .eq("seasonId", season._id)
            .eq("seasonType", "RS")
            .eq("gshlTeamId", team._id),
        )
        .first(),
    ),
  ]);
  const name = (id: string) =>
    names.find((team) => team.id === id)?.name ?? "Unknown team";
  // Weekly finalization runs the Monday after the week ends.
  const finished = new Map(
    weeks
      .filter((week) => addDays(week.end, 2) < today)
      .map((week) => [week.id, week.number]),
  );
  return {
    standings: {
      checkedAt: Date.now(),
      differences: standingsDifferences({
        weekIds: new Set(
          weeks.filter((week) => week.type === "RS").map((week) => week.id),
        ),
        usesLegacyTies: season.usesLegacyTies,
        matchups,
        standings: lines.flatMap((line) =>
          line
            ? [
                {
                  teamId: line.gshlTeamId,
                  wins: line.teamW ?? 0,
                  losses: line.teamL ?? 0,
                  ties: line.teamT ?? 0,
                },
              ]
            : [],
        ),
      }),
    },
    unscored: matchups
      .filter((row) => !row.isComplete && finished.has(row.weekId))
      .map(
        (row) =>
          `Week ${finished.get(row.weekId)} ${name(row.awayTeamId)} at ${name(row.homeTeamId)}`,
      )
      .slice(0, 20),
  };
}

async function recentDays(db: QueryCtx["db"], today: string) {
  const rows = await db
    .query("healthDays")
    .withIndex("by_date", (q) => q.gte("date", addDays(today, -ISSUE_DAYS)))
    .collect();
  return rows.map((row) => row.day);
}

async function fetchNhl(path: string): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(NHL_API + path, {
      headers: {
        accept: "application/json",
        "user-agent": "GSHL-Health-Check/1.0",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return response.json();
    if (attempt === 2 || (response.status < 500 && response.status !== 429))
      throw new Error(`NHL API returned HTTP ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 1000 * 3 ** attempt));
  }
}

export const beginCheck = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const row = await latestCheck(ctx.db);
    if (row) await ctx.db.patch(row._id, { runningSince: now });
    else
      await ctx.db.insert("healthChecks", {
        at: null,
        runningSince: now,
        error: null,
        report: null,
      });
  },
});

export const check = internalAction({
  args: { deep: v.optional(v.boolean()) },
  handler: async (ctx, { deep = false }): Promise<null> => {
    await ctx.runMutation(internal.health.beginCheck, {});
    try {
      const source = await ctx.runQuery(internal.health.checkSource, { deep });
      if (!source) {
        await ctx.runMutation(internal.health.finishCheck, {
          days: [],
          report: null,
          error: null,
        });
        return null;
      }
      const days: HealthDay[] = [];
      let requests = 0;
      let ms = 0;
      let error: string | null = null;
      const read = async (path: string) => {
        const started = Date.now();
        const value = await fetchNhl(path);
        ms += Date.now() - started;
        requests++;
        return value;
      };
      try {
        for (const day of source.days) {
          const games = parseScoreboard(
            await read(`/score/${day.date}`),
            day.date,
          );
          const started = games.filter((game) => game.phase !== "upcoming");
          const lines = [];
          for (let i = 0; i < started.length; i += 4)
            lines.push(
              ...(await Promise.all(
                started
                  .slice(i, i + 4)
                  .map(async (game) =>
                    parseBoxScore(
                      await read(`/gamecenter/${game.id}/boxscore`),
                      game,
                    ),
                  ),
              )),
            );
          days.push(
            compareDay({
              ...day,
              now: Date.now(),
              categories: source.categories,
              games,
              lines: lines.flat(),
            }),
          );
        }
      } catch (reason) {
        // Rosters and standings do not depend on the NHL.
        error = `NHL stats could not be read. ${errorSummary(reason instanceof Error ? reason.message : "")}`;
      }
      await ctx.runMutation(internal.health.finishCheck, {
        days,
        report: {
          ...source.report,
          nhlMs: requests ? Math.round(ms / requests) : null,
        },
        error,
      });
      return null;
    } catch (reason) {
      await ctx.runMutation(internal.health.finishCheck, {
        days: [],
        error:
          errorSummary(reason instanceof Error ? reason.message : "") ??
          "The check failed.",
      });
      throw reason;
    }
  },
});

/** Save one check and open or resolve problems. No report means it failed. */
export const finishCheck = internalMutation({
  args: {
    days: v.array(healthDay),
    report: v.optional(v.union(healthReport, v.null())),
    error: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { days, report, error }) => {
    const now = Date.now();
    const row = await latestCheck(ctx.db);
    const state = {
      runningSince: null,
      error,
      ...(report === undefined ? {} : { report }),
      ...(error ? {} : { at: now }),
    };
    if (row) await ctx.db.patch(row._id, state);
    else
      await ctx.db.insert("healthChecks", { at: null, report: null, ...state });
    if (report === undefined) return;

    if (report?.seasonId) {
      const seasonId = report.seasonId as Id<"seasons">;
      for (const day of days) {
        const saved = await ctx.db
          .query("healthDays")
          .withIndex("by_date", (q) => q.eq("date", day.date))
          .first();
        if (saved) await ctx.db.patch(saved._id, { seasonId, day });
        else
          await ctx.db.insert("healthDays", { seasonId, date: day.date, day });
      }
    }
    const issues = report
      ? dataIssues(await recentDays(ctx.db, leagueDay()), report)
      : [];
    const open = await openIncidents(ctx.db);
    for (const issue of issues) {
      const prior = open.find((incident) => incident.key === issue.key);
      if (prior) await ctx.db.patch(prior._id, { ...issue, lastSeenAt: now });
      else
        await ctx.db.insert("healthIncidents", {
          ...issue,
          firstSeenAt: now,
          lastSeenAt: now,
        });
    }
    for (const incident of open)
      if (!issues.some((issue) => issue.key === incident.key))
        await ctx.db.patch(incident._id, { resolvedAt: now });
    await pruneChecks(ctx, now);
  },
});

const openIncidents = (db: QueryCtx["db"]) =>
  db
    .query("healthIncidents")
    .withIndex("by_resolvedAt", (q) => q.eq("resolvedAt", undefined))
    .take(100);

async function pruneChecks(ctx: MutationCtx, now: number) {
  const [days, incidents] = await Promise.all([
    ctx.db
      .query("healthDays")
      .withIndex("by_date", (q) =>
        q.lte("date", addDays(leagueDay(), -2 * ISSUE_DAYS)),
      )
      .take(20),
    ctx.db
      .query("healthIncidents")
      .withIndex("by_resolvedAt", (q) =>
        q.gte("resolvedAt", 0).lte("resolvedAt", now - 30 * DAY),
      )
      .take(50),
  ]);
  for (const row of [...days, ...incidents]) await ctx.db.delete(row._id);
}

/** Starts a check from the dashboard unless one is already running. */
export const runCheck = mutation({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    const now = Date.now();
    const row = await latestCheck(ctx.db);
    if (row?.runningSince && now - row.runningSince < CHECK_TIMEOUT_MS) return;
    if (row?.at && now - row.at < MINUTE)
      throw new ConvexError("The data was checked less than a minute ago.");
    await scheduleAfter(ctx, 0, internal.health.check, { deep: true });
    if (row) await ctx.db.patch(row._id, { runningSince: now });
    else
      await ctx.db.insert("healthChecks", {
        at: null,
        runningSince: now,
        error: null,
        report: null,
      });
  },
});

// Function monitoring

export const collectorCursor = internalQuery({
  args: {},
  handler: async (ctx) => {
    const state = await collectorState(ctx.db);
    return { cursor: state?.cursor ?? 0, billedAt: state?.billedAt ?? 0 };
  },
});

/** Reads Convex's own execution log and usage totals into hourly rows. */
export const collect = internalAction({
  args: {},
  handler: async (ctx): Promise<null> => {
    const key = process.env.GSHL_CONVEX_METRICS_KEY?.trim();
    if (!key) {
      await ctx.runMutation(internal.health.recordUsage, { configured: false });
      return null;
    }
    const { cursor, billedAt } = await ctx.runQuery(
      internal.health.collectorCursor,
      {},
    );
    const read = async (path: string): Promise<unknown> => {
      const response = await fetch(process.env.CONVEX_CLOUD_URL + path, {
        headers: { Authorization: `Convex ${key}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok)
        throw new Error(
          response.status === 401 || response.status === 403
            ? "Convex rejected the metrics key. Create a new one and save it as GSHL_CONVEX_METRICS_KEY."
            : `Convex metrics returned HTTP ${response.status}.`,
        );
      return response.json();
    };
    const [logs, usage] = await Promise.allSettled([
      read(`/api/stream_function_logs?cursor=${cursor}`),
      Date.now() - billedAt > 55 * MINUTE
        ? read("/api/v1/get_current_usage").then(parseBilledUsage)
        : Promise.resolve(undefined),
    ]);
    const billed = usage.status === "fulfilled" ? usage.value : undefined;
    const failure = [logs, usage].find(
      (result) => result.status === "rejected",
    );
    const reason: unknown = failure?.reason;
    const error = failure && {
      error:
        errorSummary(reason instanceof Error ? reason.message : "") ??
        "Convex metrics could not be read.",
    };
    const page = (logs.status === "fulfilled" ? logs.value : {}) as {
      entries?: unknown;
      newCursor?: unknown;
    };
    await ctx.runMutation(internal.health.recordUsage, {
      configured: true,
      ...(Array.isArray(page.entries) && typeof page.newCursor === "number"
        ? {
            poll: {
              from: cursor,
              to: page.newCursor,
              ...summarizeExecutions(page.entries, cursor),
            },
          }
        : {}),
      ...(billed ? { billed } : {}),
      ...error,
    });
    return null;
  },
});

export const recordUsage = internalMutation({
  args: {
    configured: v.boolean(),
    poll: v.optional(
      v.object({
        from: v.number(),
        to: v.number(),
        windows: v.array(usageWindow),
        crons: v.array(cronRun),
      }),
    ),
    billed: v.optional(billedUsage),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { configured, poll, billed, error }) => {
    const now = Date.now();
    const prior = await collectorState(ctx.db);
    // A poll that overlapped another one would count its calls twice.
    const fresh = poll?.from === (prior?.cursor ?? 0) ? poll : undefined;
    const state = {
      configured,
      at: now,
      okAt: configured && !error ? now : prior?.okAt,
      error,
      cursor: fresh?.to ?? prior?.cursor ?? 0,
      crons: mergeCrons(prior?.crons ?? [], fresh?.crons ?? []),
      billed: billed ?? prior?.billed,
      billedAt: billed ? now : prior?.billedAt,
    };
    if (prior) await ctx.db.replace(prior._id, state);
    else await ctx.db.insert("healthCollector", state);
    if (!fresh) return;
    for (const window of fresh.windows) {
      const saved = await ctx.db
        .query("healthUsage")
        .withIndex("by_period_start", (q) =>
          q.eq("period", "hour").eq("start", window.start),
        )
        .unique();
      if (saved)
        await ctx.db.patch(saved._id, {
          missedMs: saved.missedMs + window.missedMs,
          rows: mergeUsage(saved.rows, window.rows),
        });
      else await ctx.db.insert("healthUsage", { period: "hour", ...window });
    }
    if (prior && dayStart(prior.at) < dayStart(now))
      await rollUpDay(ctx, dayStart(prior.at), now);
  },
});

/** Combine a finished UTC day into one row and drop expired history. */
async function rollUpDay(ctx: MutationCtx, start: number, now: number) {
  const hours = await ctx.db
    .query("healthUsage")
    .withIndex("by_period_start", (q) =>
      q
        .eq("period", "hour")
        .gte("start", start)
        .lte("start", start + DAY - 1),
    )
    .collect();
  const saved = await ctx.db
    .query("healthUsage")
    .withIndex("by_period_start", (q) =>
      q.eq("period", "day").eq("start", start),
    )
    .unique();
  if (hours.length) {
    const value = {
      period: "day" as const,
      start,
      missedMs: hours.reduce((sum, hour) => sum + hour.missedMs, 0),
      rows: mergeUsage(...hours.map((hour) => hour.rows)),
    };
    if (saved) await ctx.db.replace(saved._id, value);
    else await ctx.db.insert("healthUsage", value);
  }
  for (const [period, before] of [
    ["hour", hourStart(now) - 3 * DAY],
    ["day", dayStart(now) - 40 * DAY],
  ] as const) {
    const expired = await ctx.db
      .query("healthUsage")
      .withIndex("by_period_start", (q) =>
        q.eq("period", period).gte("start", 0).lte("start", before),
      )
      .take(48);
    for (const row of expired) await ctx.db.delete(row._id);
  }
}

/** The operator PC reports each stat refresh it starts and finishes. */
export const reportWorker = mutation({
  args: {
    serverSecret: v.string(),
    status: workerStatus,
    startedAt: v.number(),
    liveGames: v.boolean(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { serverSecret, error, ...report }) => {
    requireServerSecret(serverSecret);
    const now = Date.now();
    const prior = await ctx.db.query("healthWorker").first();
    const state = {
      ...report,
      at: now,
      okAt: report.status === "success" ? now : prior?.okAt,
      error: error === undefined ? undefined : errorSummary(error),
    };
    if (prior) await ctx.db.replace(prior._id, state);
    else await ctx.db.insert("healthWorker", state);
    return null;
  },
});

// Dashboard reads

export const overview = query({
  args: {},
  handler: async (ctx): Promise<HealthOverview> => {
    await requireCommissioner(ctx);
    const today = leagueDay();
    const [check, days, open, resolved, collector, worker, jobs, tasks, offer] =
      await Promise.all([
        latestCheck(ctx.db),
        recentDays(ctx.db, today),
        openIncidents(ctx.db),
        ctx.db
          .query("healthIncidents")
          .withIndex("by_resolvedAt", (q) => q.gte("resolvedAt", 0))
          .order("desc")
          .take(20),
        collectorState(ctx.db),
        ctx.db.query("healthWorker").first(),
        ctx.db
          .query("jobRuns")
          .withIndex("by_status", (q) => q.eq("status", "failed"))
          .order("desc")
          .take(5),
        ctx.db
          .query("externalTasks")
          .withIndex("by_status_createdAt", (q) => q.eq("status", "pending"))
          .first(),
        ctx.db
          .query("ufaOfferGroups")
          .withIndex("by_status_deadline", (q) => q.eq("status", "open"))
          .first(),
      ]);
    const report = check?.report ?? null;
    const seasonId = report?.seasonId as Id<"seasons"> | null | undefined;
    const written = seasonId
      ? await ctx.db
          .query("teamDayStatLines")
          .withIndex("by_seasonId_date", (q) =>
            q.eq("seasonId", seasonId).gte("date", previousDay(today)),
          )
          .take(100)
      : [];
    return {
      check: {
        at: check?.at ?? null,
        runningSince: check?.runningSince ?? null,
        error: check?.error ?? null,
        report,
      },
      days: days.reverse(),
      open: open.map(publicIncident),
      resolved: resolved.map(publicIncident),
      collector: collector && {
        configured: collector.configured,
        at: collector.at,
        okAt: collector.okAt,
        error: collector.error,
        crons: collector.crons,
        billed: collector.billed,
        billedAt: collector.billedAt,
      },
      worker: worker && {
        status: worker.status,
        startedAt: worker.startedAt,
        at: worker.at,
        okAt: worker.okAt,
        liveGames: worker.liveGames,
        error: worker.error,
      },
      lastStatWriteAt: written.length
        ? Math.max(...written.map(updatedAt)) || null
        : null,
      jobs: {
        failed: jobs
          .map((job) => ({
            name: job.jobName,
            at: job.finishedAt ?? job.createdAt,
            error: job.error ?? "No error was recorded.",
          }))
          .filter((job) => job.at > Date.now() - DAY),
        waitingTaskSince: tasks?.createdAt ?? null,
        marketDeadline: offer?.deadlineAt ?? null,
      },
    };
  },
});

function publicIncident(row: Doc<"healthIncidents">) {
  const { key, area, severity, title, detail } = row;
  const { firstSeenAt, lastSeenAt, resolvedAt } = row;
  return {
    key,
    area,
    severity,
    title,
    detail,
    firstSeenAt,
    lastSeenAt,
    resolvedAt,
  };
}

export const usage = query({
  args: {
    range: v.union(v.literal("24h"), v.literal("7d"), v.literal("30d")),
  },
  handler: async (ctx, { range }): Promise<UsageReport> => {
    await requireCommissioner(ctx);
    const now = Date.now();
    const read = (period: "hour" | "day", start: number) =>
      ctx.db
        .query("healthUsage")
        .withIndex("by_period_start", (q) =>
          q.eq("period", period).gte("start", start),
        )
        .collect();
    if (range === "24h")
      return usageReport(await read("hour", hourStart(now) - 23 * HOUR), true);
    const today = dayStart(now);
    const [days, hours] = await Promise.all([
      read("day", today - (range === "7d" ? 6 : 29) * DAY),
      read("hour", today - DAY),
    ]);
    // Yesterday's hours stand in until the first poll after midnight UTC.
    const saved = new Set(days.map((day) => day.start));
    return usageReport(
      [...days, ...hours.filter((hour) => !saved.has(dayStart(hour.start)))],
      false,
    );
  },
});
