import {
  callServerMutation,
  fetchModel,
  fetchSeasonModel,
} from "../../integrations/data/convex-store";
import type { DatabaseRecord } from "../../integrations/data/records";
import { fetchDailyGameStatus } from "../../integrations/nhl/daily-game-status";
import { rebuildSeasonStandingsForSeasonId } from "../../commands/standings/backfill-season-standings";
import { refreshDailySeasonAggregates } from "../aggregation/daily-season-aggregation";
import { refreshOpenWeekStats } from "../nhl/refresh-open-week-stats";
import { rebuildPowerRatings } from "../power/rebuild-power";
import { shiftYahooDate } from "./sync-cycle";
import {
  allScoringGamesFinished,
  assertWeeklyRosterCoverage,
  dueWeeklyRollovers,
  runWeeklyRollover,
} from "./weekly-rollover";

const HANDOFF = "weeklyEditions:completeWeeklyRefresh";

const dateKey = (value: unknown) => {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime()))
    throw new Error("Invalid scoring-week date");
  return date.toISOString().slice(0, 10);
};

/** Settles ended weeks: final stats, standings, power, then publication. */
export async function runDueWeeklyRollovers(input: {
  seasonId: string;
  today: string;
  /** Before noon, corrections may still arrive and the week stays open. */
  provisional: boolean;
  apply: boolean;
  reconciledThrough?: string;
  morningRecheckOn?: string;
  lockedRosterDates: readonly string[];
}): Promise<boolean> {
  const {
    seasonId: requestedSeasonId,
    today,
    provisional,
    apply,
    reconciledThrough,
    morningRecheckOn,
    lockedRosterDates,
  } = input;
  console.log("[weekly-rollover] Loading season and completion checkpoints.");
  const seasons = await fetchModel<Record<string, unknown>>("Season");
  const season = seasons.find((row) =>
    [row.id, row.legacyId].some((id) => String(id) === requestedSeasonId),
  );
  if (!season) throw new Error("Season not found");
  const seasonId = String(season.id);
  console.log("[weekly-rollover] Loading scoring weeks.");
  const weeks = await fetchSeasonModel<Record<string, unknown>>(
    "Week",
    seasonId,
  );
  const due = dueWeeklyRollovers({
    today,
    provisional,
    now: Date.now(),
    // This command verifies final game states and re-fetches every ended day itself.
    fullWeekRecheck: true,
    reconciledThrough,
    morningRecheckOn,
    weeks: weeks.map((row) => ({
      id: String(row.id),
      startDate: dateKey(row.startDate),
      endDate: dateKey(row.endDate),
      weeklyProvisionalCompletedAt:
        Number(row.weeklyProvisionalCompletedAt) || undefined,
      weeklyRefreshCompletedAt:
        Number(row.weeklyRefreshCompletedAt) || undefined,
    })),
  });
  if (!due.length) {
    console.log("No weekly rollover due.");
    return false;
  }
  assertWeeklyRosterCoverage(due, lockedRosterDates);
  // Standings rebuilds the whole season, so validate every pending week first.
  console.log(
    "[weekly-rollover] Validating ended-week matchups and aggregates.",
  );
  const matchups = await fetchSeasonModel<Record<string, unknown>>(
    "Matchup",
    seasonId,
  );
  const teamWeeks = await fetchSeasonModel<Record<string, unknown>>(
    "TeamWeekStatLine",
    seasonId,
  );
  for (const week of due) {
    const games = matchups.filter((row) => String(row.weekId) === week.id);
    if (
      !games.length ||
      games.some((row) =>
        [row.homeTeamId, row.awayTeamId].some(
          (team) =>
            teamWeeks.filter(
              (stats) =>
                String(stats.weekId) === week.id && stats.gshlTeamId === team,
            ).length !== 1,
        ),
      )
    )
      throw new Error(`Week ${week.id} is missing matchups or team aggregates`);
    for (
      let date = week.startDate;
      date <= week.endDate;
      date = shiftYahooDate(date, 1)
    ) {
      console.log(`[weekly-rollover] Checking final NHL games for ${date}.`);
      if (!allScoringGamesFinished(await fetchDailyGameStatus(date)))
        throw new Error(
          `NHL games for ${date} have not all finished; rollover deferred`,
        );
    }
  }
  // Do not partially apply from an operator checkout before its backend deploy.
  if (apply) {
    for (const week of due)
      await callServerMutation(HANDOFF, {
        seasonId,
        weekId: week.id,
        preflight: true,
        provisional,
      });
  }
  console.log(
    JSON.stringify({
      seasonId,
      weeks: due.map((w) => w.id),
      apply,
    }),
  );
  console.log(
    JSON.stringify(
      await refreshOpenWeekStats({
        season: season as DatabaseRecord & { id: string },
        today,
        apply,
        weekIds: due.map((week) => week.id),
      }),
      null,
      2,
    ),
  );
  await runWeeklyRollover(
    {
      aggregates: async () => {
        console.log(
          JSON.stringify(
            await refreshDailySeasonAggregates(
              season as DatabaseRecord & { id: string },
              apply,
              undefined,
              { mode: "overnight", publishSeasonOnly: true },
            ),
            null,
            2,
          ),
        );
      },
      standings: async () => {
        console.log(
          JSON.stringify(
            await rebuildSeasonStandingsForSeasonId(seasonId, apply),
          ),
        );
      },
      power: async () => {
        const result = await rebuildPowerRatings({
          seasonIds: [seasonId],
          apply,
          // Catch up every missing entering snapshot, preserving ranks through the oldest ended week.
          afterWeekId: due[0]!.id,
        });
        console.log(JSON.stringify(result));
      },
      publish: async () => {
        for (const week of due)
          await callServerMutation(HANDOFF, {
            seasonId,
            weekId: week.id,
            apply: true,
            provisional,
          });
      },
    },
    apply,
    provisional,
  );
  return true;
}
