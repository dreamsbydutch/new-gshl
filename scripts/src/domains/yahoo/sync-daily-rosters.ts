import { isDeepStrictEqual } from "node:util";
import {
  deleteAggregateRows,
  fetchModel,
  fetchSeasonModel,
  fetchPlayerDayDate,
  fetchWeekScopedModel,
  updateById,
  updateRowsById,
  upsertAggregateRows,
  removeSupersededYahooDays,
} from "../../integrations/data/convex-store";
import type { DatabaseRecord } from "../../integrations/data/records";
import { normalizeDateOnlyValue } from "../../utils/date";
import { refreshDailySeasonAggregates } from "../aggregation/daily-season-aggregation";
import { getLineupBuilder } from "../lineup/lineup-builder";
import {
  expectedScoringTeamIds,
  refreshStoredNhlDay,
  syncNhlDay,
} from "../nhl/refresh-nhl-day";
import { refreshOpenWeekStats } from "../nhl/refresh-open-week-stats";
import { selectRosterScoringCohort } from "./active-roster-teams";
import {
  planDailyYahooRosters,
  type RosterDay,
  type RosterIdentity,
  type YahooRosterPlayer,
} from "./daily-roster";
import { planDailyRosterMaintenance } from "./daily-roster-maintenance";
import { supersededPlayerWeeks } from "./superseded-player-weeks";
import { shiftYahooDate } from "./sync-cycle";

export type SupersededBackup = {
  scope: { target: string; leagueId: string; seasonId: string; date: string };
  rows: Array<Record<string, unknown> & { id: string }>;
  replacementRoster: unknown[];
  playerWeeks?: boolean;
};

export type DailyRosterSyncOptions = {
  target: string;
  leagueId: string;
  seasonId?: string;
  /** Today's league date. */
  today: string;
  /** The date to refresh. */
  date: string;
  apply: boolean;
  summary?: boolean;
  nhlOnly?: boolean;
  syncNhl?: boolean;
  currentRosters?: boolean;
  dailyPipeline?: boolean;
  aggregate?: boolean;
  aggregateMode?: "frequent" | "overnight";
  refreshOpenWeeks?: boolean;
  correctionWeekLimit?: number;
  seasonPeriodsOnly?: boolean;
};

export type DailyRosterSyncSources = {
  fetchRoster: (
    leagueId: string,
    teamId: string,
    date: string,
  ) => Promise<YahooRosterPlayer[]>;
  /** Saves and verifies rows before deletion. Without it, nothing is deleted. */
  backup?: (input: SupersededBackup) => Promise<{ sha256: string }>;
};

/** Refreshes one league date from Yahoo lineups and official NHL stats. */
export async function syncDailyRosters(
  options: DailyRosterSyncOptions,
  { fetchRoster, backup }: DailyRosterSyncSources,
): Promise<void> {
  const {
    target,
    leagueId,
    seasonId: requestedSeasonId,
    today,
    date,
    apply,
    summary,
    nhlOnly,
    syncNhl: syncNhlAfter,
    currentRosters,
    dailyPipeline,
    aggregate,
    aggregateMode = "frequent",
    refreshOpenWeeks,
    correctionWeekLimit,
    seasonPeriodsOnly,
  } = options;
  type CalendarRow = Record<string, unknown> & {
    id: string;
    startDate: unknown;
    endDate: unknown;
  };
  const seasons = await fetchModel<CalendarRow>("Season");
  const coversDate = (row: CalendarRow, targetDate = date) => {
    const start = normalizeDateOnlyValue(row.startDate);
    const end = normalizeDateOnlyValue(row.endDate);
    return !!start && !!end && start <= targetDate && targetDate <= end;
  };
  const selected = seasons.filter((season) =>
    requestedSeasonId
      ? season.id === requestedSeasonId ||
        String(season.legacyId) === requestedSeasonId
      : coversDate(season),
  );
  if (selected.length !== 1)
    throw new Error(
      `Expected one GSHL season for ${date}; found ${selected.length}. Supply --season-id to use its existing week calendar.`,
    );
  const season = selected[0]!;
  if (seasonPeriodsOnly) {
    if (
      requestedSeasonId !== season.id ||
      nhlOnly ||
      dailyPipeline ||
      syncNhlAfter ||
      refreshOpenWeeks ||
      currentRosters ||
      aggregate
    )
      throw Error(
        "Season publication requires a canonical season and no other stages",
      );
    const result = await refreshDailySeasonAggregates(
      season as DatabaseRecord & { id: string },
      apply,
      undefined,
      { mode: "overnight", publishSeasonOnly: true },
    );
    console.log(JSON.stringify(result));
    return;
  }
  const [teams, weeks] = await Promise.all([
    fetchSeasonModel<
      Record<string, unknown> & { id: string; yahooId?: string }
    >("Team", season.id),
    fetchSeasonModel<CalendarRow>("Week", season.id),
  ]);
  const selectedWeeks = weeks.filter((week) => coversDate(week));
  const lastScoringDate = weeks
    .map((row) => normalizeDateOnlyValue(row.endDate) ?? "")
    .sort()
    .at(-1);
  const finalStatsGrace =
    !!lastScoringDate &&
    date <= lastScoringDate &&
    today > lastScoringDate &&
    today <= shiftYahooDate(lastScoringDate, 2);
  if (
    !nhlOnly &&
    !refreshOpenWeeks &&
    !weeks.some((week) => coversDate(week, today)) &&
    !finalStatsGrace
  ) {
    throw new Error(
      "This source uses the current Yahoo league. Historical seasons require the historical backfill command.",
    );
  }
  if (selectedWeeks.length !== 1)
    throw new Error(
      `Expected one GSHL week covering ${date}; found ${selectedWeeks.length}.`,
    );
  const week = selectedWeeks[0]!;
  if (refreshOpenWeeks) {
    console.log(
      JSON.stringify(
        await refreshOpenWeekStats({
          season: season as DatabaseRecord & { id: string },
          today,
          apply,
          aggregateMode,
          maxWeeks: correctionWeekLimit,
        }),
        null,
        2,
      ),
    );
    return;
  }
  if (week.weeklyRefreshCompletedAt) {
    // Frozen player days remain immutable, but season/career refreshes still run.
    if (nhlOnly && aggregateMode === "overnight") {
      console.log(
        JSON.stringify(
          await refreshDailySeasonAggregates(
            season as DatabaseRecord & { id: string },
            apply,
            undefined,
            { mode: "overnight" },
          ),
          null,
          2,
        ),
      );
      return;
    }
    console.log(
      JSON.stringify({ date, weekId: week.id, skipped: "finalized-week" }),
    );
    return;
  }
  const existing = await fetchPlayerDayDate<
    Record<string, unknown> & RosterDay
  >(season.id, date);
  const syncNhl = async () => {
    const result = await syncNhlDay({
      seasonId: season.id,
      teamIds: teams.map((team) => team.id),
      date,
      apply,
    });
    console.log(JSON.stringify(result, null, 2));
  };
  const expectedTeams = await expectedScoringTeamIds(
    week as DatabaseRecord & { id: string },
    teams as (DatabaseRecord & { id: string })[],
    season.id,
  );
  const scoringTeams = teams.filter((team) => expectedTeams.includes(team.id));
  if (nhlOnly) {
    console.log(
      JSON.stringify({
        stage: "nhl-only",
        date,
        seasonId: season.id,
        apply,
      }),
    );
    console.log(
      JSON.stringify(
        await refreshStoredNhlDay({
          season: season as DatabaseRecord & { id: string },
          week: week as DatabaseRecord & { id: string },
          teams: teams as (DatabaseRecord & { id: string })[],
          existing: existing as unknown as DatabaseRecord[],
          date,
          apply,
          aggregateMode,
        }),
        null,
        2,
      ),
    );
    return;
  }
  if (
    !teams.length ||
    teams.some((team) => !/^\d+$/.test(String(team.yahooId ?? ""))) ||
    new Set(teams.map((team) => String(team.yahooId))).size !== teams.length
  ) {
    throw new Error(
      "Every GSHL team needs a unique Yahoo team ID before importing the league.",
    );
  }
  console.log(
    JSON.stringify({
      target,
      leagueId,
      seasonId: season.id,
      weekId: week.id,
      date,
      teams: teams.length,
      apply,
    }),
  );
  const players = await fetchModel<Record<string, unknown> & RosterIdentity>(
    "Player",
    { fields: ["fullName", "yahooId"] },
  );
  // Partial postseason captures cannot authorize league-wide ownership changes.
  const rawRosters = [];
  for (const team of scoringTeams) {
    const roster = await fetchRoster(leagueId, String(team.yahooId), date);
    console.log(`Yahoo team ${team.yahooId}: ${roster.length} roster players`);
    rawRosters.push({ teamId: team.id, players: roster });
  }
  const cohort = selectRosterScoringCohort(
    expectedTeams,
    teams.map((team) => team.id),
    rawRosters,
    existing,
  );
  const rosters = cohort.rosters;
  const plan = planDailyYahooRosters({
    removeMissing: !!backup,
    seasonId: season.id,
    weekId: week.id,
    date,
    rosters,
    players,
    existing: cohort.existing.map((row) => ({
      ...row,
      date: normalizeDateOnlyValue(row.date) ?? "",
    })),
  });
  if (
    plan.creates.some((created) =>
      existing.some(
        (stored) =>
          stored.playerId === created.playerId &&
          !expectedTeams.includes(stored.gshlTeamId),
      ),
    )
  )
    throw new Error(
      "An active player already has an inactive-team day; review the exact row before importing.",
    );
  console.log(
    JSON.stringify(
      summary
        ? {
            creates: plan.creates.length,
            removals: plan.removals.map((row) => ({
              id: row.id,
              playerId: row.playerId,
              teamId: row.gshlTeamId,
            })),
            updates: plan.updates.length,
            unchanged: plan.unchanged,
            identityUpdates: plan.identityUpdates,
            conflicts: plan.conflicts,
          }
        : plan,
      null,
      2,
    ),
  );
  if (plan.conflicts.length)
    throw new Error("Roster reconciliation needs review. No changes written.");
  const loadMaintenancePlan = async () => {
    const [currentPlayers, contracts, franchises, builder] = await Promise.all([
      fetchModel<Record<string, unknown> & RosterIdentity>("Player", {
        fields: [
          "fullName",
          "ownerId",
          "gshlTeamId",
          "lineupPos",
          "nhlPos",
          "posGroup",
          "seasonRating",
        ],
      }),
      fetchModel<Record<string, unknown> & { id: string }>("Contract", {
        fields: [
          "ownerId",
          "playerId",
          "contractType",
          "expiryStatus",
          "signingDate",
          "startDate",
          "expiryDate",
          "contractSalary",
          "capHit",
          "capHitEndDate",
        ],
      }),
      fetchModel<Record<string, unknown> & { id: string }>("Franchise", {
        fields: ["ownerId"],
      }),
      getLineupBuilder(),
    ]);
    const rosterSpots = Array.isArray(season.rosterSpots)
      ? season.rosterSpots
      : [];
    if (!rosterSpots.length)
      throw new Error("Season roster slots are missing.");
    const slots =
      builder.buildLineupStructureFromRosterSpots?.(rosterSpots) ??
      builder.internals?.buildLineupStructureFromRosterSpots?.(rosterSpots);
    if (!slots)
      throw new Error("Lineup optimizer did not resolve season roster slots.");
    return planDailyRosterMaintenance({
      date,
      today,
      seasonId: season.id,
      seasons,
      teams,
      franchises,
      players: currentPlayers,
      contracts,
      days: plan.rosterDays,
      findBestLineup: (rows) =>
        builder.findBestLineup(rows as DatabaseRecord[], false, slots),
    });
  };
  const maintenanceRequested = dailyPipeline || currentRosters;
  const maintenance =
    maintenanceRequested && cohort.ownershipMaintenanceAllowed
      ? await loadMaintenancePlan()
      : null;
  if (maintenanceRequested && !cohort.ownershipMaintenanceAllowed)
    console.log(
      JSON.stringify({
        stage: "current-rosters",
        skipped: "partial-postseason-scoring-cohort",
        reason:
          "Inactive Yahoo teams cannot authorize ownership removals or buyouts",
      }),
    );
  if (maintenance) {
    console.log(
      JSON.stringify(
        {
          stage: "current-rosters",
          playerUpdates: maintenance.playerUpdates.length,
          rosterReviews: summary
            ? maintenance.rosterReviews.length
            : maintenance.rosterReviews,
          teams: maintenance.lineupTeams,
          buyouts: maintenance.buyouts,
          conflicts: maintenance.conflicts,
        },
        null,
        2,
      ),
    );
    if (maintenance.conflicts.length)
      throw new Error(
        "Current roster/contract reconciliation requires review. No changes written.",
      );
  }
  const displaced = cohort.existing.filter(
    (row) =>
      row.seasonId === season.id &&
      row.weekId === week.id &&
      normalizeDateOnlyValue(row.date) === date &&
      (plan.removals.some((drop) => drop.id === row.id) ||
        plan.updates.some(
          (move) =>
            move.id === row.id && move.data.gshlTeamId !== row.gshlTeamId,
        )),
  );
  const readEmptyWeeks = async (preview: boolean) => {
    const teamIds = [...new Set(displaced.map((row) => row.gshlTeamId))];
    const [days, weeks] = await Promise.all([
      fetchWeekScopedModel<DatabaseRecord>(
        "PlayerDayStatLine",
        season.id,
        [week.id],
        teamIds,
      ),
      fetchWeekScopedModel<DatabaseRecord>(
        "PlayerWeekStatLine",
        season.id,
        [week.id],
        teamIds,
      ),
    ]);
    return supersededPlayerWeeks(
      displaced,
      preview
        ? days.filter((day) => !displaced.some((old) => old.id === day.id))
        : days,
      weeks,
    );
  };
  if (!apply) {
    if (backup && displaced.length)
      console.log(
        "Projected superseded player weeks",
        (await readEmptyWeeks(true)).map((row) => row.id),
      );
    if (syncNhlAfter || dailyPipeline)
      console.log(
        "NHL sync deferred until roster apply; new days exist only in this preview.",
      );
    if (aggregate || dailyPipeline) {
      console.log(
        "Preview uses planned Yahoo metadata and stored NHL stats. Apply refreshes NHL first. Overnight runs update team award races. Entering power refreshes at weekly rollover.",
      );
      console.log(
        JSON.stringify(
          await refreshDailySeasonAggregates(
            season as DatabaseRecord & { id: string },
            false,
            { date, days: plan.rosterDays },
            {
              mode: aggregateMode,
              ...(aggregateMode === "frequent" ? { weekIds: [week.id] } : {}),
            },
          ),
          null,
          2,
        ),
      );
    }
    return;
  }
  if (plan.removals.length) {
    // Confirm the full source again before backing up/removing any scored rows.
    const confirmedRosters = [];
    for (const team of scoringTeams)
      confirmedRosters.push({
        teamId: team.id,
        players: await fetchRoster(leagueId, String(team.yahooId), date),
      });
    const confirmed = planDailyYahooRosters({
      seasonId: season.id,
      weekId: week.id,
      date,
      rosters: selectRosterScoringCohort(
        expectedTeams,
        teams.map((team) => team.id),
        confirmedRosters,
        [],
      ).rosters,
      players,
      existing: [],
    });
    const byPlayer = (rows: typeof plan.rosterDays) =>
      [...rows].sort((a, b) => a.playerId.localeCompare(b.playerId));
    if (
      confirmed.conflicts.length ||
      !isDeepStrictEqual(
        byPlayer(confirmed.rosterDays),
        byPlayer(plan.rosterDays),
      )
    )
      throw new Error(
        "Yahoo lineup changed during capture; retry before backup.",
      );
    const fresh = await fetchPlayerDayDate<Record<string, unknown> & RosterDay>(
      season.id,
      date,
    );
    const rows = plan.removals.map(
      (row) => existing.find((stored) => stored.id === row.id)!,
    );
    if (
      rows.some(
        (row) =>
          !isDeepStrictEqual(
            row,
            fresh.find((current) => current.id === row.id),
          ),
      )
    )
      throw new Error(
        "Superseded player days changed during capture; retry before backup.",
      );
    if (!backup) throw new Error("Superseded days need a backup.");
    const saved = await backup({
      scope: { target, leagueId, seasonId: season.id, date },
      rows,
      replacementRoster: plan.rosterDays,
    });
    console.log(JSON.stringify({ stage: "superseded-day-backup", ...saved }));
    for (let offset = 0; offset < rows.length; offset += 25) {
      const batch = rows.slice(offset, offset + 25);
      const removed = await removeSupersededYahooDays({
        seasonId: season.id,
        date,
        backupSha256: saved.sha256,
        expected: batch,
      });
      if (removed.deleted !== batch.length)
        throw new Error(
          "Superseded-day deletion count differs from the verified backup.",
        );
    }
  }
  for (const update of plan.identityUpdates)
    await updateById("Player", update.id, { yahooId: update.yahooId });
  for (const update of plan.updates)
    await updateById("PlayerDayStatLine", update.id, update.data);
  for (let offset = 0; offset < plan.creates.length; offset += 25) {
    await upsertAggregateRows(
      "PlayerDayStatLine",
      plan.creates.slice(offset, offset + 25),
    );
  }
  const [after, updatedPlayers] = await Promise.all([
    fetchPlayerDayDate<Record<string, unknown> & RosterDay>(season.id, date),
    fetchModel<Record<string, unknown> & RosterIdentity>("Player", {
      fields: ["fullName", "yahooId"],
    }),
  ]);
  const remaining = planDailyYahooRosters({
    seasonId: season.id,
    weekId: week.id,
    date,
    rosters,
    players: updatedPlayers,
    existing: selectRosterScoringCohort(
      expectedTeams,
      teams.map((team) => team.id),
      rawRosters,
      after,
    ).existing.map((row) => ({
      ...row,
      date: normalizeDateOnlyValue(row.date) ?? "",
    })),
  });
  if (
    remaining.creates.length ||
    remaining.identityUpdates.length ||
    remaining.updates.length ||
    remaining.removals.length ||
    remaining.conflicts.length
  ) {
    throw new Error(
      "Roster verification still has differences; rerun the dry run.",
    );
  }
  console.log(
    `Verified ${remaining.unchanged} roster days; no remaining metadata differences.`,
  );
  if (backup && displaced.length) {
    const rows = await readEmptyWeeks(false);
    if (rows.length) {
      const saved = await backup({
        scope: { target, leagueId, seasonId: season.id, date },
        rows,
        playerWeeks: true,
        replacementRoster: plan.rosterDays,
      });
      console.log(
        JSON.stringify({ stage: "superseded-week-backup", ...saved }),
      );
      if (
        rows.length > 50 ||
        !isDeepStrictEqual(rows, await readEmptyWeeks(false))
      )
        throw new Error(
          "Superseded weeks changed or exceeded the single-batch limit. Review the backup.",
        );
      const result = await deleteAggregateRows(
        "PlayerWeekStatLine",
        rows.map((row) => row.id),
      );
      if (result.deleted !== rows.length)
        throw new Error("Superseded week removal count mismatch.");
    }
  }
  if (syncNhlAfter || dailyPipeline) {
    await syncNhl();
  }
  if (maintenance) {
    // Confirm the full league membership again before any irreversible contract change.
    // This also catches a player picked up by another Yahoo team during the NHL fetch.
    if (maintenance.buyouts.length) {
      for (const captured of rawRosters) {
        const team = teams.find((row) => row.id === captured.teamId)!;
        const latest = await fetchRoster(leagueId, String(team.yahooId), date);
        const members = (rows: typeof latest) =>
          rows
            .map((p) => p.yahooId)
            .sort()
            .join(",");
        if (members(latest) !== members(captured.players))
          throw new Error(
            "Yahoo league membership changed during import; rerun the preview before buyouts.",
          );
      }
    }
    // Refetch after the NHL stage: ownership/contracts may have changed during capture.
    const current = await loadMaintenancePlan();
    if (JSON.stringify(current) !== JSON.stringify(maintenance))
      throw new Error(
        "Roster or contract state changed during the import; rerun the preview before current-roster writes.",
      );
    await updateRowsById(
      "Player",
      maintenance.playerUpdates.map((update) => ({
        id: update.id,
        data: { ...update.data, updatedAt: Date.now() },
      })),
    );
    for (const buyout of maintenance.buyouts)
      await updateById("Contract", buyout.id, {
        ...buyout.data,
        updatedAt: Date.now(),
      });
    const verified = await loadMaintenancePlan();
    if (
      verified.playerUpdates.length ||
      verified.buyouts.length ||
      verified.conflicts.length
    )
      throw new Error(
        "Current roster/buyout verification has remaining differences; rerun the preview.",
      );
    console.log(
      `Verified current rosters and optimized lineups for ${teams.length} teams; processed ${maintenance.buyouts.length} buyouts.`,
    );
  }
  if (aggregate || dailyPipeline) {
    console.log(
      JSON.stringify(
        await refreshDailySeasonAggregates(
          season as DatabaseRecord & { id: string },
          true,
          undefined,
          {
            mode: aggregateMode,
            ...(aggregateMode === "frequent" ? { weekIds: [week.id] } : {}),
          },
        ),
        null,
        2,
      ),
    );
  }
}
