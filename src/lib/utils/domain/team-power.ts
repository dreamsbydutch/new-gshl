import type {
  TeamPowerInput,
  PowerProfile,
  PublishedPower,
} from "../../types/team-power";

export const POWER_PROFILE = {
  halfLife: 4,
  priorWeeks: 0.5,
  talentWeight: 0.05,
  talentSignal: "category",
} as const satisfies PowerProfile;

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
  teams: readonly TeamPowerInput[],
  profile: PowerProfile = POWER_PROFILE,
): PublishedPower[] {
  if (
    !Number.isFinite(profile.halfLife) ||
    profile.halfLife <= 0 ||
    !Number.isFinite(profile.priorWeeks) ||
    profile.priorWeeks <= 0 ||
    !(profile.talentWeight >= 0 && profile.talentWeight <= 1)
  )
    throw Error("Invalid power profile");
  const completed = teams[0]?.impact.length ?? 0;
  if (
    teams.length < 2 ||
    new Set(teams.map((t) => t.id)).size !== teams.length ||
    teams.some((t) => t.impact.length !== completed || !t.id)
  )
    throw Error("Expected a common entering week and distinct teams");
  const standardize = (values: readonly number[]) => {
    if (!values.length) return () => 0;
    if (!values.every(Number.isFinite)) throw Error("Non-finite team signal");
    const mean = average(values);
    const sd = Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
    return (v: number) => (sd > 1e-9 ? (v - mean) / sd : 0);
  };
  const opening = teams.map((t) => (t.openingRoster + t.ownerScore) / 2);
  const startZ = standardize(opening);
  const weights = Array.from(
    { length: completed },
    (_, i) => 0.5 ** ((completed - 1 - i) / profile.halfLife),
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
  const overallZ = standardize(
    teams.flatMap((t) => (t.rosterOverall == null ? [] : [t.rosterOverall])),
  );
  // Frozen within-week spreads replace the old matchup-dependent form scale.

  const projected = teams.map((t, i) => {
    const played = observations[i]!;
    const spread = [0, 0.7, 0.53, 0.44, 0.41][played] ?? 0.4;
    const category =
      t.expectedCategoryPoints === null ? 0 : talentZ(t.expectedCategoryPoints);
    const overall = t.rosterOverall == null ? 0 : overallZ(t.rosterOverall);
    const signal =
      profile.talentSignal === "category"
        ? category
        : profile.talentSignal === "overall"
          ? overall
          : (category + overall) / 2;
    const index = enteringPowerIndex(
      startZ(opening[i]!),
      spread * formZ(form[i]!),
      signal,
      played,
      profile,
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
  return projected.map((row) => ({
    ...row,
    rank: 1 + projected.filter((other) => other.grade > row.grade).length,
  }));
}

export function enteringPowerIndex(
  openingZ: number,
  form: number,
  categoryZ: number,
  completed: number,
  profile: PowerProfile = POWER_PROFILE,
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
  const p = profile.priorWeeks / (completed + profile.priorWeeks);
  return (
    50 +
    25 *
      (p * openingZ +
        (1 - p) *
          ((1 - profile.talentWeight) * form +
            profile.talentWeight * categoryZ))
  );
}

const average = (a: readonly number[]) =>
  a.reduce((s, v) => s + v, 0) / a.length;

export const TEAM_WEEK_POWER_FIELDS = [
  "powerRating",
  "powerElo",
  "powerEloPre",
  "powerEloPost",
  "powerEloDelta",
  "powerEloExpected",
  "powerEloK",
  "powerStatScore",
  "powerStatEwma",
  "powerTalent",
  "gmLadderRating",
  "powerGmScore",
  "powerHistoryPrior",
  "powerComposite",
  "powerRk",
] as const;
