import {
  POWER_PROFILE,
  projectTeamPower,
} from "../../../../src/lib/utils/domain/team-power";
import type {
  TeamPowerInput,
  PowerProfile,
} from "../../../../src/lib/types/team-power";
import { openingSignals } from "../ranking/team-publication";
import { completed } from "./team-power";
import type { DatabaseRecord as Row } from "../../integrations/data/records";

export type History = {
  teams: Row[];
  weeks: Row[];
  teamWeekStatLines: Row[];
  matchups: Row[];
};
type Game = { home: string; away: string; win: number; consolation?: boolean };
export type Week = {
  year: number;
  week: number;
  playoff?: boolean;
  enteringStarts?: number[];
  teams: TeamPowerInput[];
  games: Game[];
  stored: Map<string, number>;
};
type Observation = { year: number; week: number; gap: number; win: number };
const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

/** Build all predictors before appending this week's completed results. */
export function replay(
  year: number,
  data: History,
  projections: Parameters<typeof openingSignals>[1] = [],
  includePlayoffs = false,
): Week[] {
  const ids = data.teams.map((t) => String(t._id));
  const starts = new Map(ids.map((id) => [id, 0]));
  const impacts = new Map(ids.map((id) => [id, [] as (number | null)[]]));
  const opening = new Map(
    ids.map((id) => [id, openingSignals(id, projections)]),
  );
  if (new Set(ids).size !== ids.length || ids.length < 2)
    throw Error("Invalid team cohort");
  const weeks = data.weeks
    .filter(
      (w) => w.weekType === "RS" || (includePlayoffs && w.weekType === "PO"),
    )
    .sort((a, b) => Number(a.weekNum) - Number(b.weekNum));
  return weeks.map((w) => {
    const stats = new Map(
      data.teamWeekStatLines
        .filter((r) => r.weekId === w._id)
        .map((r) => [String(r.gshlTeamId), r]),
    );
    const stored = new Map<string, number>();
    if (stats.size !== ids.length) throw Error("Incomplete weekly cohort");
    const teams = ids.map((id) => {
      const row = stats.get(id);
      if (!row)
        throw Error(
          "Missing team-week in " + year + " week " + String(w.weekNum),
        );
      const details = row.powerTalentDetails as Row | undefined;
      if (
        details?.snapshotDate &&
        String(details.snapshotDate) > String(w.startDate)
      )
        throw Error("Future roster in " + year);
      const supported = details?.rosterSize !== 0 && Number(w.weekNum) !== 1;
      if (typeof row.powerRating === "number") stored.set(id, row.powerRating);
      return {
        id,
        ...opening.get(id)!,
        impact: [...impacts.get(id)!],
        expectedCategoryPoints:
          supported && typeof details?.expectedCategoryPoints === "number"
            ? details.expectedCategoryPoints
            : null,
        rosterOverall:
          supported && typeof (row.talentRating ?? row.powerTalent) === "number"
            ? Number(row.talentRating ?? row.powerTalent)
            : null,
      };
    });
    const games: Game[] = [];
    const played = new Set<string>();
    for (const m of data.matchups.filter(
      (m) => m.weekId === w._id && completed(m),
    )) {
      const home = String(m.homeTeamId),
        away = String(m.awayTeamId);
      if (
        m.homeScore === "" ||
        m.awayScore === "" ||
        !stats.has(home) ||
        !stats.has(away) ||
        m.homeScore == null ||
        m.awayScore == null ||
        !Number.isFinite(Number(m.homeScore)) ||
        !Number.isFinite(Number(m.awayScore))
      )
        throw Error("Incomplete matchup in " + year);
      played.add(home);
      played.add(away);
      const margin = Number(m.homeScore) - Number(m.awayScore);
      if (margin !== 0)
        games.push({
          home,
          away,
          win: Number(margin > 0),
          ...(m.gameType === "LT" ? { consolation: true } : {}),
        });
    }
    const enteringStarts = ids.map((id) => starts.get(id)!);
    for (const id of ids) {
      if (includePlayoffs && played.has(id)) {
        const count = Number(stats.get(id)?.GS);
        if (!Number.isFinite(count) || count < 0)
          throw Error("Invalid starts in " + year);
        starts.set(id, starts.get(id)! + count);
      }
      const stat = stats.get(id);
      const value = stat?.performanceImpact ?? stat?.teamWeeklyImpact;
      if (played.has(id) && typeof value !== "number")
        throw Error("Missing played impact in " + year);
      impacts.get(id)!.push(played.has(id) ? Number(value) : null);
    }
    return {
      year,
      week: Number(w.weekNum),
      teams,
      games,
      stored,
      ...(includePlayoffs ? { enteringStarts } : {}),
      ...(w.weekType === "PO" ? { playoff: true } : {}),
    };
  });
}

function score(weeks: Week[], profile: PowerProfile) {
  const games: Observation[] = [],
    moves: number[] = [],
    errors: number[] = [];
  const last = new Map<string, number>();
  for (const w of weeks) {
    const ratings = new Map(
      projectTeamPower(w.teams, profile).map((t) => [t.id, t]),
    );
    for (const [id, r] of ratings) {
      const key = w.year + "|" + id,
        prev = last.get(key);
      if (prev != null) moves.push(Math.abs(prev - r.rank));
      last.set(key, r.rank);
      if (w.stored.has(id)) errors.push(Math.abs(r.grade - w.stored.get(id)!));
    }
    for (const g of w.games)
      games.push({
        year: w.year,
        week: w.week,
        gap: ratings.get(g.home)!.grade - ratings.get(g.away)!.grade,
        win: g.win,
      });
  }
  return {
    games,
    meanRankMove: mean(moves),
    storedComparisons: errors.length,
    meanGradeError: mean(errors),
    maxGradeError: Math.max(...errors),
  };
}

const probability = (gap: number, slope: number) =>
  1 / (1 + Math.exp(-gap * slope));
/** Symmetric home/away logistic calibration, fitted only on earlier games. */
export function calibrate(games: readonly Pick<Observation, "gap" | "win">[]) {
  if (!games.length) throw Error("Empty calibration set");
  if (games.every((g) => g.gap === 0)) return 0;
  let low = 0,
    high = 1;
  for (let i = 0; i < 32; i++) {
    const mid = (low + high) / 2;
    const gradient = games.reduce(
      (s, g) => s + g.gap * (probability(g.gap, mid) - g.win),
      0,
    );
    if (gradient > 0) high = mid;
    else low = mid;
  }
  return (high + low) / 2;
}
export function metrics(games: Observation[], slope: number) {
  if (!games.length) throw Error("Empty evaluation set");
  return {
    n: games.length,
    accuracy: mean(
      games.map((g) =>
        g.gap === 0 ? 0.5 : Number(Number(g.gap > 0) === g.win),
      ),
    ),
    brier: mean(games.map((g) => (probability(g.gap, slope) - g.win) ** 2)),
  };
}
export function candidates() {
  const profiles: PowerProfile[] = [];
  for (const halfLife of [2, 3, 4, 5, 6])
    for (const priorWeeks of [0.5, 1, 2, 3, 4])
      for (const talentWeight of [0, 0.05, 0.1, 0.15, 0.2])
        for (const talentSignal of ["category", "overall", "blend"] as const) {
          if (!talentWeight && talentSignal !== "category") continue;
          profiles.push({ halfLife, priorWeeks, talentWeight, talentSignal });
        }
  return profiles;
}
export function evaluateFormModels(history: Week[]) {
  const training = history.filter((w) => w.year < 2024);
  const holdout = history.filter((w) => w.year >= 2024);
  function select(profile: PowerProfile) {
    const { games } = score(training, profile);
    const slope = calibrate(games.filter((g) => g.year < 2019));
    return {
      profile,
      validation: metrics(
        games.filter((g) => g.year >= 2019),
        slope,
      ),
    };
  }
  const ranked = candidates()
    .map(select)
    .sort((a, b) => a.validation.brier - b.validation.brier);
  function evaluate(profile: PowerProfile) {
    const calibration = score(training, profile).games;
    const slope = calibrate(calibration);
    const { games, ...diagnostics } = score(holdout, profile);
    return {
      ...select(profile),
      ...diagnostics,
      slope,
      calibrationGames: calibration.length,
      heldOut: metrics(games, slope),
      early: metrics(
        games.filter((g) => g.week >= 2 && g.week <= 5),
        slope,
      ),
      bySeason: [...new Set(games.map((g) => g.year))].map((year) => ({
        year,
        ...metrics(
          games.filter((g) => g.year === year),
          slope,
        ),
      })),
    };
  }
  return {
    candidates: ranked.length,
    baseline: evaluate(POWER_PROFILE),
    selected: evaluate(ranked[0]!.profile),
  };
}
