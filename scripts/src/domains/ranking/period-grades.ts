import {
  periodScorer,
  periodGrade,
  type Observation,
} from "../../runtime/player-period-grade";
import type { DatabaseRecord as Stats } from "../../integrations/data/records";
import { careerImpactKey, impactId } from "./uniform-impact";
import {
  GOALIE_WEEK_GRADE_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
} from "../../../../src/lib/utils/domain/gshl-performance-rating";

export function periodFields(grade: number | null, goalieRelief = false) {
  return {
    performanceRating: grade,
    performanceRatingVersion: goalieRelief
      ? GOALIE_WEEK_GRADE_VERSION
      : PLAYER_PERIOD_GRADE_VERSION,
  };
}

export function createPeriodGrader(seasons: Stats[], weeks: Stats[]) {
  const byId = new Map(seasons.map((s) => [impactId(s), s]));
  const phases = new Map(weeks.map((w) => [impactId(w), w.weekType]));
  const markets = new Map<string, ReturnType<typeof periodScorer>>();
  function observe(
    row: Stats,
    period: "week" | "split" | "total",
    goalieMinutes?: readonly number[],
  ) {
    const id = String(row.seasonId),
      season = byId.get(id);
    if (
      !season ||
      !Array.isArray(season.categories) ||
      !season.categories.every(
        (category): category is string => typeof category === "string",
      )
    )
      throw Error("Missing grading season");
    let score = markets.get(id);
    if (!score) {
      score = periodScorer(
        Number(season.year),
        season.categories,
        String(season.legacyId) === "1" ? 1 : 2,
      );
      markets.set(id, score);
    }
    return score(row, period, goalieMinutes);
  }
  function grade(
    row: Stats,
    period: "week" | "split" | "total",
    goalieMinutes?: readonly number[],
  ) {
    const phase =
      period === "week" ? phases.get(String(row.weekId)) : row.seasonType;
    if (!phase) throw Error("Missing scoring phase");
    const observation = observe(row, period, goalieMinutes);
    return periodFields(
      periodGrade(observation, period, phase),
      observation?.goalieRelief,
    );
  }
  // Sum the signed, win-adjusted contributions before applying the career curve.
  // Teams have season-specific IDs, so a career split retains its split scale.
  function careers(parents: Stats[], split: boolean) {
    const totals = new Map<string, { impact: number; starts: number }>();
    for (const row of parents) {
      const key = careerImpactKey(row, split);
      const o = observe(row, split ? "split" : "total");
      if (!o) continue;
      const aggregate = totals.get(key) ?? { impact: 0, starts: 0 };
      aggregate.impact += o.impact;
      aggregate.starts += Number(row.GS);
      totals.set(key, aggregate);
    }
    return (row: Stats) => {
      const group = totals.get(careerImpactKey(row, split));
      if ((group?.starts ?? 0) !== Number(row.GS))
        throw Error("Career workload differs from season lines");
      const position = row.posGroup;
      if (position !== "F" && position !== "D" && position !== "G")
        throw Error("Missing career position");
      const o: Observation | null = group
        ? { position, impact: group.impact }
        : null;
      return periodFields(
        periodGrade(o, split ? "split" : "career", row.seasonType),
      );
    };
  }
  return { observe, grade, careers };
}

/** NHL seasons share the position curves and are never ranked against each other.
 * Null means there is nothing to grade, which is not the same as a zero grade. */
const nhlScorers = new Map<number, ReturnType<typeof periodScorer>>();
export function positionalNhlRating(row: Stats, year: number) {
  if (row.posGroup === "G" && !(Number(row.TOI) > 0 && Number(row.SA) > 0))
    return null;
  let score = nhlScorers.get(year);
  if (!score) {
    score = periodScorer(year);
    nhlScorers.set(year, score);
  }
  return periodGrade(score(row, "nhl"), "nhl");
}
