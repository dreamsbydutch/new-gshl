import { fetchSeasonModel } from "../../integrations/data/convex-store";
import type { DatabaseRecord } from "../../integrations/data/records";
import {
  refreshDailySeasonAggregates,
  type DailyAggregationMode,
} from "../aggregation/daily-season-aggregation";
import { expectedRosterTeamIds } from "../yahoo/active-roster-teams";
import {
  parseDailyNhlPlayerStatSyncOptions,
  runDailyNhlPlayerStatSync,
} from "./daily-player-stats-sync";

type Row = DatabaseRecord & { id: string };

/** Imports one NHL date into the stored player days, without rollups. */
export async function syncNhlDay(input: {
  seasonId: string;
  teamIds: readonly string[];
  date: string;
  apply: boolean;
}) {
  const result = await runDailyNhlPlayerStatSync(
    parseDailyNhlPlayerStatSyncOptions([
      "--season-id",
      input.seasonId,
      "--date",
      input.date,
      "--team-ids",
      input.teamIds.join(","),
      ...(input.apply ? ["--apply"] : []),
    ]),
  );
  if (result.skippedDates.length || !result.datesSynced.includes(input.date))
    throw new Error(
      "NHL sync did not complete the requested date; later stages were not run.",
    );
  return result;
}

export async function expectedScoringTeamIds(
  week: Row,
  teams: readonly Row[],
  seasonId: string,
) {
  return expectedRosterTeamIds(
    week,
    teams,
    await fetchSeasonModel<DatabaseRecord>("Matchup", seasonId),
  );
}

/** Updates stats for rosters already stored on a date, then their rollups. */
export async function refreshStoredNhlDay(input: {
  season: Row;
  week: Row;
  teams: readonly Row[];
  existing: readonly DatabaseRecord[];
  date: string;
  apply: boolean;
  aggregateMode: DailyAggregationMode;
}) {
  const { season, week, teams, existing, date, apply, aggregateMode } = input;
  const expected = await expectedScoringTeamIds(week, teams, season.id);
  if (
    !teams.length ||
    expected.some(
      (teamId) => !existing.some((row) => row.gshlTeamId === teamId),
    )
  )
    throw new Error(
      "NHL-only sync requires stored player days for every season team.",
    );
  const sync = await syncNhlDay({
    seasonId: season.id,
    teamIds: teams.map((team) => team.id),
    date,
    apply,
  });
  const aggregates = await refreshDailySeasonAggregates(
    season,
    apply,
    undefined,
    {
      mode: aggregateMode,
      ...(aggregateMode === "frequent" ? { weekIds: [week.id] } : {}),
    },
  );
  return { sync, aggregates };
}
