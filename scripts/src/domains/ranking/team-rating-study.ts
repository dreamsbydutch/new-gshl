import {
  DRAFT_GM_WEIGHT,
  rankBalance,
  percentile,
} from "../../../../src/lib/utils/domain/draft-merit";
export {
  percentile,
  draftMerit,
  type DraftContribution,
} from "../../../../src/lib/utils/domain/draft-merit";
export {
  powerGrade,
  projectTeamPower,
  enteringPowerIndex,
} from "../../../../src/lib/utils/domain/team-power";
const average = (a: readonly number[]) =>
  a.reduce((s, v) => s + v, 0) / a.length;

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
  draft: number | null;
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
  // Rank balances are centered at 50 in percentile space. Twice the gain
  // over a halfway-regressed opening projection keeps tied gains exact.
  const performances = teams.map((t) => t.performance);
  const projections = teams.map((t) => t.openingRoster);
  const expectation = (t: AwardEvidence) =>
    2 * rankBalance(performances, t.performance) -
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
      [...(t.draft === null ? [] : [t.draft]), ...t.goalieWeeks].some(
        (v) => !Number.isFinite(v) || v < 0 || v > 100,
      )
    )
      throw Error("Incomplete team award evidence");
    const standing = pct(t, (v) => -v.standing),
      production = percentile(performances, t.performance);
    const draft = t.draft;
    const pickup = pct(t, (v) => v.additionsImpact);
    const above = pct(t, expectation);
    const decisions = pct(t, bench),
      coverage = pct(t, miss);
    return {
      id: t.id,
      hart: 0.85 * production + standingsWeights.hart * standing,
      norris: scoreCategory(t, "defense"),
      vezina:
        0.85 * average(t.goalieWeeks) + 0.15 * scoreCategory(t, "goalieSeason"),
      calder: draft,
      jackAdams:
        0.55 * coverage + 0.2 * decisions + 0.15 * above + 0.1 * production,
      GMOY:
        0.56 * pickup +
        DRAFT_GM_WEIGHT * (draft ?? 50) +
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
