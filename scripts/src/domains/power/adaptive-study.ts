import {
  calibrate,
  metrics,
  type History,
  type Week,
} from "./evaluate-form-models";
import { completed } from "./team-power";
import {
  earlyPower,
  liveFactors,
  factors,
  relative,
  weekEvidence,
  type Factor,
} from "./early-experiments";
import type {
  EarlyEvidence,
  EarlyTeam,
} from "../../../../src/lib/types/team-power";
import { projectTeamPower } from "../../../../src/lib/utils/domain/team-power";

export type Opening = { id: string; opening: string[] };
export type EarlyWeek = Omit<Week, "teams"> & { teams: EarlyTeam[] };
type Prior = Map<string, { players: Set<string>; strength: number }>;
export function prepare(
  weeks: Week[],
  data: History,
  opening: Opening[],
  prior: Prior,
) {
  const franchise = new Map(
    data.teams.map((t) => [String(t._id), String(t.franchiseId)]),
  );
  const roster = new Map(opening.map((t) => [t.id, new Set(t.opening)]));
  const ids = weeks[0]!.teams.map((t) => t.id);
  const history = new Map(ids.map((id) => [id, [] as EarlyEvidence[]]));
  const output: EarlyWeek[] = [];
  const seed = relative(
    weeks[0]!.teams.map((t) => t.openingRoster + t.ownerScore),
  );
  const next: Prior = new Map();
  const strength = relative(
    ids.map((id) => {
      const values = data.teamWeekStatLines.filter(
        (r) =>
          r.gshlTeamId === id &&
          typeof (r.performanceImpact ?? r.teamWeeklyImpact) === "number" &&
          data.weeks.some((w) => w._id === r.weekId && w.weekType === "RS"),
      );
      return (
        values.reduce((a, r) => a + Number(r.performanceImpact ?? r.teamWeeklyImpact), 0) /
        Math.max(1, values.length)
      );
    }),
  );
  ids.forEach((id, i) => {
    const players = roster.get(id);
    if (!players) throw Error("Missing opening roster");
    next.set(franchise.get(id)!, { players, strength: strength[i]! });
  });
  for (const week of weeks.filter((w) => w.week <= 5)) {
    const w = data.weeks.find(
      (r) => r.weekType === "RS" && Number(r.weekNum) === week.week,
    )!;
    const rows = ids.map(
      (id) =>
        data.teamWeekStatLines.find(
          (r) => r.weekId === w._id && r.gshlTeamId === id,
        )!,
    );
    const teams = week.teams.map((t, i) => {
      const past = prior.get(franchise.get(t.id)!);
      const players = roster.get(t.id)!;
      const continuity =
        past && players.size
          ? ([...players].filter((id) => past.players.has(id)).length /
              players.size) *
            past.strength
          : 0;
      const projectedVolume = Number(
        (rows[i]!.powerTalentDetails as Record<string, unknown>)
          .projectedAppearances,
      );
      if (!Number.isFinite(projectedVolume))
        throw Error("Missing entering projection");
      return {
        ...t,
        continuity,
        projectedVolume,
        evidence: [...history.get(t.id)!],
      };
    });
    output.push({ ...week, teams });
    const games = data.matchups.filter(
      (m) => m.weekId === w._id && completed(m),
    );
    const opponents = ids.map((id) => {
      const game = games.find(
        (g) => g.homeTeamId === id || g.awayTeamId === id,
      );
      return game
        ? ids.indexOf(
            String(game.homeTeamId === id ? game.awayTeamId : game.homeTeamId),
          )
        : -1;
    });
    const closed = weekEvidence(
      rows,
      Number(w.gameDays),
      opponents.map((i) => seed[i] ?? 0),
    );
    ids.forEach((id, i) => {
      if (opponents[i]! >= 0) history.get(id)!.push(closed[i]!);
    });
  }
  return { output, next };
}

export function study(weeks: EarlyWeek[], all: Week[], includeGrid = false) {
  const games = (w: Week, ratings: ReturnType<typeof projectTeamPower>) => {
    const grades = new Map(ratings.map((r) => [r.id, r.grade]));
    return w.games.map((g) => ({
      year: w.year,
      week: w.week,
      win: g.win,
      gap: grades.get(g.home)! - grades.get(g.away)!,
    }));
  };
  const base = all.flatMap((w) => games(w, projectTeamPower(w.teams)));
  const slopes = Array.from({ length: 8 }, (_, i) =>
    calibrate(base.filter((g) => g.year < 2019 + i)),
  );
  const early = weeks.filter((w) => w.week >= 2);
  function evaluate(enabled: Factor[], separate: boolean, final: boolean) {
    const features = new Set(enabled);
    const predictions = early
      .filter((w) => final || w.year < 2024)
      .flatMap((w) => games(w, earlyPower(w.teams, w.week, features)));
    let sum = 0,
      correct = 0,
      n = 0;
    const byYear = [];
    for (let y = final ? 2024 : 2019; y <= (final ? 2026 : 2023); y++) {
      const slope = separate
        ? calibrate(predictions.filter((g) => g.year < y))
        : slopes[y - 2019]!;
      const m = metrics(
        predictions.filter((g) => g.year === y),
        slope,
      );
      sum += m.brier * m.n;
      correct += m.accuracy * m.n;
      n += m.n;
      byYear.push(+m.brier.toFixed(5));
    }
    return { enabled, separate, n, correct, brier: sum / n, byYear };
  }
  const policies = Array.from({ length: 2 ** factors.length }, (_, mask) =>
    factors.filter((_, i) => mask & (1 << i)),
  );
  const ranked = policies
    .flatMap((f) => [evaluate(f, false, false), evaluate(f, true, false)])
    .sort((a, b) => a.brier - b.brier);
  const winner = ranked[0]!;
  const finalists = [
    ...new Set([
      ...ranked.filter(
        (r) =>
          (!r.separate && r.enabled.length <= 1) ||
          r.enabled.length === factors.length ||
          !r.enabled.length ||
          (r.enabled.length === liveFactors.size &&
            r.enabled.every((f) => liveFactors.has(f))),
      ),
      winner,
    ]),
  ];
  return {
    count: ranked.length,
    selected: winner,
    ...(includeGrid ? { validationGrid: ranked } : {}),
    results: finalists.map((r) => ({
      ...evaluate(r.enabled, r.separate, true),
      validation: r.brier,
    })),
  };
}
