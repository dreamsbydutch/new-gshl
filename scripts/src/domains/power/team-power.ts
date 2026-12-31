import { projectAdaptivePower } from "../../../../src/lib/utils/domain/early-power";
import type { DatabaseRecord as Row } from "../../integrations/data/records";
import { seasonCategoryKey } from "../../../../src/lib/utils/domain/season-category";
import { openingSignals } from "../ranking/team-publication";
import { projectTeamPower } from "../../../../src/lib/utils/domain/team-power";
import { matchupMerit } from "../ranking/team-rating-study";
import { impactDate, impactId } from "../ranking/uniform-impact";
import type { PowerRankingEngineResult } from "./power-engine";

// Match PowerRankingsAlgo's legacy score fallback. An explicit false means
// the displayed scores are live, even when both teams have scored.
export function completed(game: Row) {
  if (!game.homeTeamId || !game.awayTeamId) return false;
  if (typeof game.isComplete === "boolean") return game.isComplete;
  return [game.homeScore, game.awayScore].every(
    (score) => score != null && score !== "",
  );
}

function officialMargin(game: Row, categories: number) {
  const score = (value: unknown) => {
    if (
      (typeof value !== "number" && typeof value !== "string") ||
      !String(value).trim() ||
      !Number.isSafeInteger(Number(value)) ||
      Number(value) < 0
    )
      throw Error("Invalid official matchup score");
    return Number(value);
  };
  const home = score(game.homeScore),
    away = score(game.awayScore);
  if (home + away > categories)
    throw Error("Official matchup scores exceed available categories");
  return home - away;
}

/** Keep the runtime's eligible weeks and diagnostic Elo/GM ladder. Compute
 * every published forecast using only evidence available entering that week. */
export function createPowerPublisher(source: {
  season: Row;
  weeks: Row[];
  teams: Row[];
  teamWeeks: Row[];
  matchups: Row[];
  projections: Parameters<typeof openingSignals>[1];
}) {
  const { season, teams, teamWeeks, matchups, projections } = source;
  const ids = teams.map(impactId),
    categories = new Set((season.categories as string[]).map(seasonCategoryKey))
      .size;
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
            "powerTalent",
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
              : (((useSaved ? stored : update)?.powerTalent as number | null) ??
                null),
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
          powerComposite: (p.index - 50) / 25,
          powerStatEwma: p.form,
          powerStatScore: p.formScore,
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
        const importance = rs
          ? 55
          : ({ LT: 48, QF: 68, SF: 74, F: 80 } as Record<string, number>)[
              String(m.gameType)
            ]!;
        const actual = (id: string) => {
          const grade = row(id)?.teamGrade;
          if (typeof grade !== "number")
            throw Error("Missing completed team week grade");
          return grade;
        };
        const outcome = completed(m)
          ? {
              homeGrade: actual(home.id),
              awayGrade: actual(away.id),
              margin: officialMargin(m, categories),
              categories,
            }
          : undefined;
        const g = matchupMerit(
          home.percentile,
          away.percentile,
          importance,
          outcome,
          impactDate(week.startDate),
        );
        Object.assign(patch, {
          homeRank: home.rank,
          awayRank: away.rank,
          rating: g.grade,
          ratingPre: g.pre,
          ratingRealized: g.realized,
          ratingCompetitive: g.competitive,
          ratingImportance: importance,
          ratingRosterStrength: (home.percentile + away.percentile) / 2,
        });
      }
    }
    for (const id of ids) {
      const t = played.has(id) ? row(id) : undefined;
      if (t && Number(t.GS) > 0 && t.teamWeeklyImpact == null)
        throw Error("Rebuild team weekly impact before power");
      history
        .get(id)!
        .push(t?.teamWeeklyImpact == null ? null : Number(t.teamWeeklyImpact));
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
