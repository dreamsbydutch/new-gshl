import { weeklyTalent } from "../../../../src/lib/utils/domain/team-week-power";
import { projectAdaptivePower } from "../../../../src/lib/utils/domain/early-power";
import type { DatabaseRecord as Row } from "../../integrations/data/records";
import { leagueDay } from "../../../../src/lib/utils/core/league-day";
import {
  matchupRatings,
  matchupImportance,
  matchupCloseness,
  realizedMatchupRating,
  matchupMerit,
} from "../../../../src/lib/utils/domain/matchup-rating";
import { openingSignals } from "../ranking/team-publication";
import { projectTeamPower } from "../../../../src/lib/utils/domain/team-power";
import { impactDate, impactId } from "../ranking/uniform-impact";
import type { PowerRankingEngineResult } from "./power-engine";

// Only the calculation engine emits raw talent. Persist the display scale.
function engineTalentRating(row: Row) {
  if (row.powerTalent == null || !Number.isFinite(Number(row.powerTalent)))
    return null;
  const value = Number(row.powerTalent);
  const forecast =
    row.powerTalentModel === "weekly-roster-category-v1" ||
    row.powerTalentModel === "weekly-roster-overall-v1";
  return Math.max(0, Math.min(100, forecast ? value : 50 + (value - 67.5) * 4));
}

// Match PowerRankingsAlgo's legacy score fallback. An explicit false means
// the displayed scores are live, even when both teams have scored.
export function completed(game: Row) {
  if (!game.homeTeamId || !game.awayTeamId) return false;
  if (typeof game.isComplete === "boolean") return game.isComplete;
  return [game.homeScore, game.awayScore].every(
    (score) => score != null && score !== "",
  );
}

export function matchupPerformance(
  game: Row,
  categories: readonly string[],
  home?: Row,
  away?: Row,
) {
  if (!completed(game)) return null;
  const closeness = matchupCloseness(game, categories);
  if (closeness === null) throw Error("Invalid official matchup score");
  const a = home?.performanceRating,
    b = away?.performanceRating;
  if (typeof a !== "number" || typeof b !== "number") {
    if ((home?.GS === 0 && a == null) || (away?.GS === 0 && b == null))
      return null;
    throw Error("Missing completed team week grade");
  }
  return realizedMatchupRating(a, b, closeness);
}

/** Build only changed canonical patches. The publisher verifies each source row again. */
export function matchupChanges(games: readonly Row[], updates: readonly Row[]) {
  const byId = new Map(games.map((game) => [impactId(game), game]));
  return updates.flatMap(({ id, ...fields }) => {
    const expected = byId.get(String(id));
    if (!expected) throw Error("Unknown matchup in rating publication");
    const next = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) =>
          value !== undefined && (expected[key] ?? null) !== value,
      ),
    );
    return Object.keys(next).length ? [{ id: String(id), expected, next }] : [];
  });
}

/** Keep the runtime's eligible weeks. Diagnostic inputs stay internal. Compute
 * every published forecast using only evidence available entering that week. */
export function createPowerPublisher(source: {
  todayDate?: string | null;
  /** The week whose rollover may reconcile the next opening-day preview. */
  afterWeekId?: string | undefined;
  season: Row;
  weeks: Row[];
  teams: Row[];
  teamWeeks: Row[];
  matchups: Row[];
  projections: Parameters<typeof openingSignals>[1];
}) {
  const { season, teams, teamWeeks, matchups, projections } = source;
  const ids = teams.map(impactId);
  const today = source.todayDate ?? leagueDay();
  const history = new Map(ids.map((id) => [id, [] as (number | null)[]]));
  const latest = new Map<string, number>();
  function publishWeek(week: Row, updates: Row[], selected: Row[]) {
    const wid = impactId(week),
      rs = week.weekType === "RS";
    const rows = teamWeeks.filter((t) => t.weekId === wid);
    const fixtures = matchups.filter((t) => t.weekId === wid);
    const played = new Set(
      fixtures.filter(completed).flatMap((m) => [m.homeTeamId, m.awayTeamId]),
    );
    const row = (id: string) => rows.find((t) => t.gshlTeamId === id);
    if (updates.length || selected.length) {
      const inputs = ids.map((id) => {
        const update = updates.find((t) => t.gshlTeamId === id),
          stored = row(id);
        const details = (r?: Row) => r?.powerTalentDetails as Row | undefined;
        const fresh = details(update),
          saved = details(stored);
        // An archived snapshot records the as-of projection. A missing dated
        // roster must never replace it with a later roster or a draft fallback.
        const cutoff = impactDate(week.startDate);
        const useSaved =
          saved &&
          saved.snapshotDate &&
          String(saved.snapshotDate) <= cutoff &&
          saved.expectedCategoryPoints != null &&
          (saved.snapshotDate === cutoff ||
            !fresh?.snapshotDate ||
            String(fresh.snapshotDate) <= String(saved.snapshotDate));
        if (update && useSaved && stored) {
          // The roster is frozen, but the runtime also carries forward the
          // league's dated NHL observations for the next opening lineup.
          const grades =
            update.powerTalentModel === stored.powerTalentModel
              ? fresh?.overallGrades
              : undefined;
          for (const field of [
            "powerTalentDetails",
            "powerTalentModel",
            "talentRating",
          ])
            update[field] = stored[field];
          if (grades != null)
            update.powerTalentDetails = { ...saved, overallGrades: grades };
        }
        const evidence = useSaved ? saved : fresh;
        const points =
          evidence?.rosterSize === 0 ? null : evidence?.expectedCategoryPoints;
        return {
          id,
          ...openingSignals(id, projections),
          impact: history.get(id)!,
          rosterOverall:
            evidence?.rosterSize === 0 || Number(week.weekNum) === 1
              ? null
              : ((useSaved && stored
                  ? weeklyTalent(stored)
                  : (update?.powerTalent as number | null)) ?? null),
          expectedCategoryPoints:
            Number(week.weekNum) === 1 || points == null
              ? null
              : Number(points),
        };
      });
      const projected = rs
        ? projectAdaptivePower(inputs, Number(week.weekNum))
        : projectTeamPower(inputs);
      const get = (id: unknown) => {
        const p = projected.find((t) => t.id === id);
        if (!p) throw Error("Unknown team in power cohort");
        return p;
      };
      for (const update of updates) {
        const p = get(update.gshlTeamId);
        Object.assign(update, {
          powerRating: p.grade,
          powerRk: p.rank,
          formRating: Math.max(0, Math.min(100, 50 + 40 * p.form)),
          talentRating:
            update.talentRating !== undefined
              ? weeklyTalent(update)
              : engineTalentRating(update),
        });
        if (
          rs ||
          fixtures.some((m) => [m.homeTeamId, m.awayTeamId].includes(p.id))
        )
          latest.set(p.id + "|" + week.weekType, p.rank);
      }
      for (const patch of selected) {
        const m = fixtures.find((t) => impactId(t) === patch.id)!,
          home = get(m.homeTeamId),
          away = get(m.awayTeamId);
        const importance = matchupImportance(m.gameType);
        const performanceRating = matchupPerformance(
          m,
          season.categories as string[],
          row(home.id),
          row(away.id),
        );
        const g = matchupMerit(
          home.percentile,
          away.percentile,
          importance,
          undefined,
          impactDate(week.startDate),
        );
        const previous =
          source.afterWeekId &&
          source.weeks.find((w) => impactId(w) === source.afterWeekId);
        const start = impactDate(week.startDate);
        const rollover =
          previous &&
          !previous.weeklyRefreshCompletedAt &&
          start === today &&
          Number(previous.weekNum) + 1 === Number(week.weekNum);
        const frozen = completed(m) || (start <= today && !rollover);
        const preview = frozen ? matchupRatings(m).previewRating : null;
        Object.assign(patch, {
          homeRank: home.rank,
          awayRank: away.rank,
          previewRating: preview ?? g.pre,
          performanceRating,
        });
      }
    }
    for (const id of ids) {
      const t = played.has(id) ? row(id) : undefined;
      const impact = t?.performanceImpact;
      if (t && Number(t.GS) > 0 && impact == null)
        throw Error("Rebuild team weekly impact before power");
      history.get(id)!.push(impact == null ? null : Number(impact));
    }
  }
  function finish(result: PowerRankingEngineResult) {
    result.seasonUpdates = (result.seasonUpdates ?? []).filter((t) => {
      const rank = latest.get(t.gshlTeamId + "|" + t.seasonType);
      if (rank === undefined) return false;
      t.powerRk = rank;
      return true;
    });
    result.updatedSeasonRows = result.seasonUpdates.length;
    // The legacy runtime also emits intermediate scores. Only persist the two snapshots.
    result.matchupUpdates = (result.matchupUpdates ?? []).map(
      ({ id, homeRank, awayRank, previewRating, performanceRating }) => ({
        id,
        homeRank,
        awayRank,
        previewRating,
        performanceRating,
      }),
    );
    // Publish only the entering snapshot, never the legacy engine diagnostics.
    result.weekUpdates = (result.weekUpdates ?? []).map((row) =>
      Object.fromEntries(
        [
          "seasonId",
          "weekId",
          "gshlTeamId",
          "powerRating",
          "powerRk",
          "formRating",
          "talentRating",
          "powerTalentModel",
          "powerTalentDetails",
        ]
          .filter((key) => row[key] !== undefined)
          .map((key) => [key, row[key]]),
      ),
    );
    return result;
  }

  return { publishWeek, finish };
}

export function ratePowerUpdates(
  result: PowerRankingEngineResult,
  source: Parameters<typeof createPowerPublisher>[0],
) {
  const publisher = createPowerPublisher(source);
  let count = 0;
  for (const week of [...source.weeks].sort(
    (a, b) => Number(a.weekNum) - Number(b.weekNum),
  )) {
    const updates = (result.weekUpdates ?? []).filter(
      (t) => t.weekId === impactId(week),
    );
    const games = (result.matchupUpdates ?? []).filter((g) =>
      source.matchups.some(
        (m) => m.weekId === impactId(week) && impactId(m) === g.id,
      ),
    );
    count += updates.length + games.length;
    publisher.publishWeek(week, updates, games);
  }
  if (
    count !==
    (result.weekUpdates?.length ?? 0) + (result.matchupUpdates?.length ?? 0)
  )
    throw Error("Unknown week or matchup in power updates");
  return publisher.finish(result);
}
