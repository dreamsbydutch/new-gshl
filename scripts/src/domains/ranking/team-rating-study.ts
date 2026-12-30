/**
 * Team grades for publication and validation. Inputs are completed regular
 * seasons or season-to-date snapshots with a common cutoff across all teams.
 * Keep the underlying impact, standings, and published awards intact.
 */
const powerKnots = [
  [-2.302, 1],
  [-1.664, 5],
  [-1.298, 10],
  [-1.081, 15],
  [-0.922, 20],
  [-0.74, 25],
  [-0.582, 30],
  [-0.434, 35],
  [-0.282, 40],
  [-0.11, 45],
  [0, 50],
  [0.197, 55],
  [0.324, 60],
  [0.462, 65],
  [0.611, 70],
  [0.754, 75],
  [0.904, 80],
  [1.108, 85],
  [1.319, 90],
  [1.586, 95],
  [1.975, 99],
] as const;

/** Equal-season reference, 2014–15 to 2025–26. The opening projection
 * disperses much more than a rolling average. Freeze the spread by exposure
 * so adding teams, weeks or seasons never refits the display scale. */
function powerPercentile(index: number, completed: number) {
  if (!Number.isFinite(index) || !Number.isInteger(completed) || completed < 0)
    throw Error("Invalid power index or completed week count");
  const spread = [25, 16, 13.4, 11.5, 11][completed] ?? 10.5;
  const x = (index - 50) / spread;
  const [floor] = powerKnots[0];
  if (x < floor)
    return Math.exp(((x - floor) * 4) / (powerKnots[1][0] - floor));
  const upper = powerKnots.findIndex(([v]) => v > x);
  const j = upper < 0 ? powerKnots.length - 1 : upper;
  const [a, p] = powerKnots[j - 1]!;
  const [b, q] = powerKnots[j]!;
  return p + ((q - p) * (x - a)) / (b - a);
}

/** Map the historical 5th and 95th percentiles to 20 and 80 without clipping. */
function displayPower(percentile: number) {
  return 50 + (percentile - 50) * (30 / 45);
}

export function powerGrade(index: number, completed: number) {
  return displayPower(powerPercentile(index, completed));
}

/** Supply one cohort entering the same week. History is chronological,
 * unrounded weekly impact, excluding the week being predicted. Null is a bye. */
export function projectTeamPower(
  teams: readonly {
    id: string;
    openingRoster: number;
    ownerScore: number;
    impact: readonly (number | null)[];
    expectedCategoryPoints: number | null;
  }[],
) {
  const completed = teams[0]?.impact.length ?? 0;
  if (
    teams.length < 2 ||
    new Set(teams.map((t) => t.id)).size !== teams.length ||
    teams.some((t) => t.impact.length !== completed || !t.id)
  )
    throw Error("Expected a common entering week and distinct teams");
  const standardize = (values: readonly number[]) => {
    if (!values.every(Number.isFinite)) throw Error("Non-finite team signal");
    const mean = average(values);
    const sd = Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
    return (v: number) => (sd > 1e-9 ? (v - mean) / sd : 0);
  };
  const opening = teams.map((t) => (t.openingRoster + t.ownerScore) / 2);
  const startZ = standardize(opening);
  const weights = Array.from(
    { length: completed },
    (_, i) => 0.5 ** ((completed - 1 - i) / 4),
  );
  const observations = teams.map(
    (t) => t.impact.filter((v) => v !== null).length,
  );
  const form = teams.map((t) => {
    let total = 0,
      weight = 0;
    t.impact.forEach((v, i) => {
      if (v === null) return;
      total += v * weights[i]!;
      weight += weights[i]!;
    });
    return weight ? total / weight : 0;
  });
  const formZ = standardize(form.filter((_, i) => observations[i]! > 0));
  const talent = teams.flatMap((t) =>
    t.expectedCategoryPoints === null ? [] : [t.expectedCategoryPoints],
  );
  const talentZ = standardize(talent);
  // Frozen within-week spreads replace the old matchup-dependent form scale.

  return teams.map((t, i) => {
    const played = observations[i]!;
    const spread = [0, 0.7, 0.53, 0.44, 0.41][played] ?? 0.4;
    const category =
      t.expectedCategoryPoints === null ? 0 : talentZ(t.expectedCategoryPoints);
    const index = enteringPowerIndex(
      startZ(opening[i]!),
      spread * formZ(form[i]!),
      category,
      played,
    );
    const percentile = powerPercentile(index, played);
    return {
      id: t.id,
      index,
      percentile,
      form: form[i]!,
      formScore: spread * formZ(form[i]!),
      grade: displayPower(percentile),
    };
  });
}

export function enteringPowerIndex(
  openingZ: number,
  form: number,
  categoryZ: number,
  completed: number,
) {
  if (
    !Number.isInteger(completed) ||
    completed < 0 ||
    !Number.isFinite(openingZ)
  )
    throw Error("Invalid opening power inputs");
  if (!completed) return 50 + 25 * openingZ;
  if (!Number.isFinite(form) || !Number.isFinite(categoryZ))
    throw Error("Invalid in-season power inputs");
  const p = 0.5 / (completed + 0.5);
  return 50 + 25 * (p * openingZ + (1 - p) * (0.95 * form + 0.05 * categoryZ));
}

function rankBalance(values: readonly number[], value: number) {
  if (
    !values.length ||
    !Number.isFinite(value) ||
    values.some((v) => !Number.isFinite(v))
  )
    throw Error("Expected finite observations");
  return values.reduce((s, v) => s + Math.sign(value - v), 0);
}

export function percentile(values: readonly number[], value: number) {
  return 50 + (50 * rankBalance(values, value)) / values.length;
}

const average = (a: readonly number[]) =>
  a.reduce((s, v) => s + v, 0) / a.length;

export type DraftContribution = {
  pick: number;
  total: number;
  retained: number;
};

/** Compare a selection with other nearby non-keeper picks in its own draft.
 * Include known unused picks at zero. Missing or disputed identities should
 * be resolved or excluded explicitly before calling this function. */
export function draftMerit(
  picks: readonly DraftContribution[],
  teamCount: number,
) {
  if (
    !Number.isInteger(teamCount) ||
    teamCount < 2 ||
    picks.some(
      (p) =>
        !Number.isInteger(p.pick) ||
        p.pick < 1 ||
        !Number.isFinite(p.total) ||
        !Number.isFinite(p.retained),
    ) ||
    new Set(picks.map((t) => t.pick)).size !== picks.length
  )
    throw Error("Invalid draft pool");
  const sorted = [...picks].sort((a, b) => a.pick - b.pick);
  const retained = sorted.map((p) => p.retained),
    total = sorted.map((p) => p.total);
  const surplus = sorted.map((p, i) => {
    const peers = sorted
      .slice(Math.max(0, i - teamCount), i + teamCount + 1)
      .filter((t) => t !== p);
    return (
      p.total - (peers.length ? average(peers.map((t) => t.total)) : p.total)
    );
  });
  return new Map(
    sorted.map((p, i) => [
      p.pick,
      0.5 * percentile(surplus, surplus[i]!) +
        0.3 * percentile(retained, p.retained) +
        0.2 * percentile(total, p.total),
    ]),
  );
}

export const standingsWeights = { hart: 0.15, GMOY: 0.1 } as const;
export type AwardEvidence = {
  id: string;
  performance: number;
  standing: number;
  defense: readonly number[];
  goalieWeeks: readonly number[];
  goalieSeason: readonly number[];
  missed: number;
  starts: number;
  bad: number;
  alternatives: number;
  openingRoster: number;
  additionsImpact: number;
  draft: readonly number[];
};

/** One full cohort. Category values must be oriented so higher is better.
 * Goalie week credit is zero on a forfeit. Input standings are official
 * ordinal ranks. A missing draft is ineligible, not a zero-value draft. */
export function teamAwardCandidates(teams: readonly AwardEvidence[]) {
  const first = teams[0];
  if (
    !first ||
    teams.length < 2 ||
    new Set(teams.map((t) => t.id)).size !== teams.length
  )
    throw Error("Expected distinct teams");
  const pct = (t: AwardEvidence, fn: (v: AwardEvidence) => number) =>
    percentile(teams.map(fn), fn(t));
  const scoreCategory = (t: AwardEvidence, key: "defense" | "goalieSeason") =>
    average(t[key].map((_, i) => pct(t, (v) => v[key][i]!)));
  const miss = (t: AwardEvidence) => -t.missed / (t.starts + t.missed);
  const bad = teams.reduce((s, t) => s + t.bad, 0);
  const alternatives = Math.max(
    1,
    teams.reduce((s, t) => s + t.alternatives, 0),
  );
  // A small bench sample should carry less weight than repeated decisions.
  // Scale by league opportunities so equivalent rates stay tied.
  const bench = (t: AwardEvidence) =>
    -(t.bad * alternatives + 10 * bad) / (t.alternatives + 10);
  // Equal gains must stay tied even when a rank step is a repeating decimal.
  // Counting teams below minus teams above preserves half-rank ties.
  const performances = teams.map((t) => t.performance);
  const projections = teams.map((t) => t.openingRoster);
  const expectation = (t: AwardEvidence) =>
    rankBalance(performances, t.performance) -
    rankBalance(projections, t.openingRoster);
  return teams.map((t) => {
    if (
      !t.defense.length ||
      !t.goalieWeeks.length ||
      !t.goalieSeason.length ||
      t.defense.length !== first.defense.length ||
      t.goalieWeeks.length !== first.goalieWeeks.length ||
      t.goalieSeason.length !== first.goalieSeason.length ||
      t.starts <= 0 ||
      t.missed < 0 ||
      t.bad < 0 ||
      t.alternatives < t.bad ||
      ![t.starts, t.missed, t.bad, t.alternatives, t.standing].every(
        Number.isFinite,
      ) ||
      t.standing < 1 ||
      t.standing > teams.length ||
      [...t.draft, ...t.goalieWeeks].some(
        (v) => !Number.isFinite(v) || v < 0 || v > 100,
      )
    )
      throw Error("Incomplete team award evidence");
    const standing = pct(t, (v) => -v.standing),
      production = percentile(performances, t.performance);
    const draft = t.draft.length ? average(t.draft) : null;
    const pickup = pct(t, (v) => v.additionsImpact);
    const above = pct(t, expectation);
    const decisions = pct(t, bench),
      coverage = pct(t, miss);
    return {
      id: t.id,
      hart: 0.85 * production + standingsWeights.hart * standing,
      norris: scoreCategory(t, "defense"),
      vezina:
        0.65 * average(t.goalieWeeks) + 0.35 * scoreCategory(t, "goalieSeason"),
      calder: draft,
      jackAdams:
        0.55 * coverage + 0.2 * decisions + 0.15 * above + 0.1 * production,
      GMOY:
        0.56 * pickup +
        0.17 * (draft ?? 50) +
        0.17 * production +
        standingsWeights.GMOY * standing,
      evidence: { standing, production, coverage, decisions, above, pickup },
    };
  });
}

export function finalMatchupRating(preview: number, realized: number) {
  if (![preview, realized].every(Number.isFinite))
    throw Error("Invalid matchup grade");
  return 0.25 * preview + 0.75 * realized;
}

/** Use entering power percentiles before display scaling for previews and
 * completed games. Realized quality uses the two actual weekly grades. */
export function matchupMerit(
  home: number,
  away: number,
  importance: number,
  result?: {
    homeGrade: number;
    awayGrade: number;
    margin: number;
    categories: number;
  },
  weekStart?: string,
) {
  if (![home, away, importance].every(Number.isFinite))
    throw Error("Invalid matchup preview");
  const close = Math.max(0, 100 - Math.abs(home - away));
  // Week 14 was live at migration. Keep its published previews through
  // finalization and replay. Closed history uses the recalibrated weights.
  const legacy = weekStart === "2026-12-28";
  const pre =
    ((legacy ? 0.55 : 0.6) * (home + away)) / 2 +
    (legacy ? 0.3 : 0.25) * close +
    0.15 * importance;
  if (!result) return { pre, realized: null, grade: pre, competitive: close };
  const { homeGrade, awayGrade, margin, categories } = result;
  if (
    ![homeGrade, awayGrade, margin].every(Number.isFinite) ||
    !Number.isInteger(categories) ||
    categories < 1 ||
    Math.abs(margin) > categories
  )
    throw Error("Invalid matchup result");
  const closeness = 1 - Math.abs(margin) / categories;
  const realized =
    (0.65 * (homeGrade + awayGrade)) / 2 + 0.35 * 100 * closeness;
  return {
    pre,
    realized,
    grade: finalMatchupRating(pre, realized),
    competitive: 100 * closeness,
  };
}
