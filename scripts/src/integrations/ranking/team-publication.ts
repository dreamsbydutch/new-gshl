import { draftProgress } from "../../../../src/lib/utils/domain/draft-merit";
import { leagueDay } from "../../../../src/lib/utils/core/league-day";
import { getLineupBuilder } from "../../domains/lineup/lineup-builder";
import { replayLineupDecisions } from "../../domains/aggregation/replay-lineup-decisions";
import {
  impactId,
  impactDate,
  type ImpactTable,
} from "../../domains/ranking/uniform-impact";
import {
  rateTeamPeriods,
  frozenExposure,
  type TeamInputs,
} from "../../domains/ranking/team-publication";
import type { DatabaseRecord as Row } from "../data/records";
import * as store from "../data/convex-store";
import { ensureTargetCalendarExposure } from "./target-calendar-exposure";
import { parsePlayerDayCalendarExposure } from "../../domains/ranking/player-day-calendar-exposure";
import {
  resolveArchiveDbPath,
  sha256,
} from "../data/sqlite-player-day-archive";
import { existsSync } from "node:fs";

/** A restored week can contain only part of its archived roster. Live corrections win. */
export function mergeTeamSourceDays(live: Row[], archived: Row[]) {
  const key = (r: Row) => {
    if (!r.playerId || !r.date) throw Error("Missing player-day identity");
    return JSON.stringify([r.seasonId, r.playerId, impactDate(r.date)]);
  };
  const present = new Set(live.map(key));
  if (present.size !== live.length) throw Error("Duplicate live player-day");
  const result = [...live];
  const seen = new Set<string>();
  for (const row of archived) {
    const id = key(row);
    if (seen.has(id)) throw Error("Duplicate archived player-day");
    seen.add(id);
    if (!present.has(id)) result.push(row);
  }
  return result;
}
export async function teamSourceDays(seasonId: string, weeks: string[]) {
  const live = await store.fetchWeekScopedModel<Row>(
    "PlayerDayStatLine",
    seasonId,
    weeks,
  );
  return withArchivedTeamDays(seasonId, weeks, live);
}

/** Reuse the already paged live rows; only fill wholly archived weeks. */
export async function withArchivedTeamDays(
  seasonId: string,
  weeks: string[],
  live: Row[],
) {
  const path = resolveArchiveDbPath();
  if (!existsSync(path)) return live;
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (
      !db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE name='effective_player_day_stat_lines'",
        )
        .get()
    )
      return live;
    const wanted = new Set(weeks);
    const archived: Row[] = [];
    for (const record of db
      .prepare(
        "SELECT effective_json,effective_checksum FROM effective_player_day_stat_lines WHERE season_id=?",
      )
      .iterate(seasonId)) {
      const raw = String(record.effective_json);
      if (sha256(raw) !== record.effective_checksum)
        throw Error("Invalid archived team source checksum");
      const day = JSON.parse(raw) as Row;
      if (day.seasonId !== seasonId) throw Error("Archive season mismatch");
      if (wanted.has(String(day.weekId))) archived.push(day);
    }
    return mergeTeamSourceDays(live, archived);
  } finally {
    db.close();
  }
}
export async function lineupEvidence(season: Row, weeks: Row[], days: Row[]) {
  const builder = await getLineupBuilder();
  const slots = builder.buildLineupStructureFromRosterSpots!(
    season.rosterSpots as string[],
  );
  const regular = new Set(
    weeks.filter((w) => w.weekType === "RS").map(impactId),
  );
  const groups = new Map<string, Row[]>(),
    decisions: TeamInputs["decisions"] = new Map();
  for (const r of days) {
    if (!regular.has(String(r.weekId))) continue;
    const key = r.gshlTeamId + "|" + impactDate(r.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  for (const [key, group] of groups) {
    if (group.some((r) => r.lineupAccountingFinalized === false)) {
      decisions.set(key, { bad: 0, alternatives: 0 });
      continue;
    }
    const result = replayLineupDecisions(
      group,
      slots,
      builder.internals!.isEligibleForPosition!,
    );
    decisions.set(key, {
      bad: result.bad.length,
      alternatives: result.alternatives,
    });
  }
  return decisions;
}
export async function rateTeamSets(
  season: Row,
  weeks: Row[],
  days: Row[],
  sets: Partial<Record<ImpactTable, Row[]>>,
) {
  const id = impactId(season),
    seasons = sets.teamSeasonStatLines ?? [],
    full = !!seasons.length;
  const read = (m: Parameters<typeof store.fetchSeasonModel>[0]) =>
    store.fetchSeasonModel<Row>(m, id);
  const [
    teamDays,
    teamWeeks,
    fixtures,
    splits,
    totals,
    { picks, teamIds, standings },
    decisions,
  ] = await Promise.all([
    sets.teamDayStatLines?.length
      ? sets.teamDayStatLines
      : read("TeamDayStatLine"),
    sets.teamWeekStatLines?.length
      ? sets.teamWeekStatLines
      : full
        ? read("TeamWeekStatLine")
        : [],
    seasons.some((r) => r.seasonType === "PO") ? read("Matchup") : [],
    full
      ? sets.playerSplitStatLines?.length
        ? sets.playerSplitStatLines
        : read("PlayerSplitStatLine")
      : [],
    full
      ? sets.playerTotalStatLines?.length
        ? sets.playerTotalStatLines
        : read("PlayerTotalStatLine")
      : [],
    full
      ? store.readTeamDraftInputs<Row>(id, season.draftStartAt)
      : { teamIds: [], picks: [], standings: [] },
    lineupEvidence(season, weeks, days),
  ]);
  const needed = new Set(
    teamWeeks.filter((t) => Number(t.GS) > 0).map((t) => String(t.weekId)),
  );
  const known = weeks.flatMap((w) => {
    const exposure = frozenExposure(w);
    return exposure
      ? [
          {
            weekId: impactId(w),
            startDate: impactDate(w.startDate),
            endDate: impactDate(w.endDate),
            meanGamesPerNhlTeam: exposure,
          },
        ]
      : [];
  });
  const calendar = await ensureTargetCalendarExposure(
    { version: "owner-independent-nhl-calendar-exposure-v1", weeks: known },
    weeks,
    [season],
    days.filter((d) => needed.has(String(d.weekId))),
  );
  const exposure = new Map(
    parsePlayerDayCalendarExposure(calendar).map((w) => [
      w.weekId,
      w.meanGamesPerNhlTeam,
    ]),
  );
  // Freeze the first published opening roster signal for the entire cohort.
  const frozen = standings.flatMap((r) =>
    typeof r.awardOpeningRoster === "number"
      ? [
          {
            teamId: String(r.gshlTeamId),
            rosterScore: r.awardOpeningRoster,
            ownerScore: 0,
          },
        ]
      : [],
  );
  const projections =
    full &&
    Number(season.year) > 2027 &&
    !teamIds.every((id) => frozen.some((r) => r.teamId === id))
      ? await (
          await import("../../domains/power/power-engine")
        ).openingProjections(id)
      : frozen;
  const today = leagueDay();
  rateTeamPeriods({
    today,
    year: Number(season.year),
    cats: season.categories as string[],
    weeks,
    days,
    teamDays,
    teamWeeks,
    seasons,
    fixtures,
    splits,
    totals,
    picks,
    draftProgress: draftProgress(
      weeks,
      seasons.filter((r) => r.seasonType === "RS"),
      leagueDay(),
      season.endDate,
    ),
    standings,
    teamIds,
    decisions,
    exposure,
    projections,
  });
}
