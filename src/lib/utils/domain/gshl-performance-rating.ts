import reference from "./gshl-performance-rating-reference.json";
import teamDayReference from "./team-day-rating-reference.json";
import { logisticGrade } from "./logistic-grade";
import {
  GSHL_PERFORMANCE_RATING_VERSION,
  isContributionVersion,
  isGshlRatingPeriod,
  isPlayerDayGradeVersion,
  isTeamDayImpactVersion,
  MARKET_APPEARANCE_VERSION,
  MARKET_RATING_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
  PLAYOFF_RATING_VERSION,
  supportsRatingPeriod,
  TEAM_DAY_PERCENTILE_VERSION,
  teamDayImpactName,
  type GshlRatingPeriod,
  type TeamDayFormat,
  type TeamDayImpactVersion,
} from "./rating-versions";

export * from "./rating-versions";

// Frozen regular-season impact medians and interquartile ranges, with each
// completed season weighted equally within its league format. Keep the format
// in the source version so compact records need no date or live season lookup.
const teamDayFormats = {
  2015: [0.17351, 7.59464],
  2016: [1.39901, 6.64919],
  2017: [2.039755, 7.9487425],
  2021: [2.719, 7.9406625],
  2025: [2.271225, 7.892545],
} as const satisfies Record<TeamDayFormat, readonly [number, number]>;

export function teamDayImpactVersion(year: number): TeamDayImpactVersion {
  const first =
    year >= 2025
      ? 2025
      : year >= 2021
        ? 2021
        : year >= 2017
          ? 2017
          : year === 2016
            ? 2016
            : 2015;
  return teamDayImpactName(3, first);
}

// Signed hundredths of an expected win at a 90 grade. Replacement is 50.
const fullSeasonAnchor = 183.81563645880168;
// Counted starts and the adjusted impact earning 90 among similar RS stints.
// Interpolate between historical cohorts (see RATINGS-VALIDATION.md).
const splitAnchors = [
  [1, 10],
  [3, 14],
  [5, 25],
  [8, 30],
  [13, 45],
  [18, 60],
  [23, 102],
  [28, 134],
  [36, fullSeasonAnchor],
] as const;

function splitAnchor(starts: number): number {
  if (starts <= 1) return splitAnchors[0][1];
  for (let i = 1; i < splitAnchors.length; i++) {
    const [count, anchor] = splitAnchors[i]!;
    if (starts <= count) {
      const [previousStarts, previousAnchor] = splitAnchors[i - 1]!;
      const fraction = (starts - previousStarts) / (count - previousStarts);
      return previousAnchor + fraction * (anchor - previousAnchor);
    }
  }
  return fullSeasonAnchor;
}
// One to three week runs. A 90 stands as high among the 2,058 playoff totals
// ending 2015-2026 as among regular seasons. See RATINGS-VALIDATION.md.
const playoffAnchor = 29;
// Scale the shared calendar once. Missed and benched games still cost value.
// Ending year -> NHL games through the last GSHL RS date, full NHL games,
// club count. Fallback for seasons without a stored nhlSchedule. Add new
// seasons to the season document. RATINGS-VALIDATION.md has the procedure.
const schedules: Partial<Record<number, [number, number, number]>> = {
  2015: [1083, 1230, 30],
  2016: [1082, 1230, 30],
  2017: [1067, 1230, 30],
  2018: [1061, 1271, 31],
  2019: [1064, 1271, 31],
  2020: [1064, 1082, 31],
  2021: [684, 868, 31],
  2022: [1051, 1312, 32],
  2023: [1112, 1312, 32],
  2024: [1133, 1312, 32],
  2025: [1123, 1312, 32],
  2026: [1118, 1312, 32],
  2027: [1137, 1344, 32], // Scheduled through March 14, subject to rescheduling.
};
/** The season document's year and optional stored NHL calendar. */
export type RatingSeason = { year?: unknown; nhlSchedule?: unknown };

const warnedSchedules = new Set<string>();
function warnSchedule(message: string) {
  if (warnedSchedules.has(message)) return;
  warnedSchedules.add(message);
  console.warn(message);
}

function ratingSchedule(
  season: number | RatingSeason | undefined,
): [number, number, number] {
  const { year: rawYear, nhlSchedule } =
    typeof season === "object"
      ? season
      : { year: season, nhlSchedule: undefined };
  const year = numeric(rawYear);
  if (nhlSchedule !== undefined && nhlSchedule !== null) {
    const { cutoffGames, totalGames, clubs } = nhlSchedule as Record<
      string,
      unknown
    >;
    if (
      Number.isInteger(cutoffGames) &&
      Number.isInteger(totalGames) &&
      Number.isInteger(clubs) &&
      Number(cutoffGames) > 0 &&
      Number(cutoffGames) <= Number(totalGames) &&
      Number(clubs) >= 2
    )
      return [Number(cutoffGames), Number(totalGames), Number(clubs)];
    warnSchedule(
      `Season ${year} has an invalid nhlSchedule; ignoring it for ratings`,
    );
  }
  const known = year === null ? undefined : schedules[year];
  if (known) return known;
  if (year !== null)
    warnSchedule(
      `Season ${year} has no NHL schedule; ratings assume 70 of 82 games. Set seasons.nhlSchedule`,
    );
  return [70, 82, 2];
}

const marketAnchors: Record<
  Exclude<GshlRatingPeriod, "teamDayStatLines">,
  number
> = {
  playerDayStatLines: 8,
  playerWeekStatLines: 13,
  playerSplitStatLines: fullSeasonAnchor,
  playerTotalStatLines: fullSeasonAnchor,
  playerCareerSplitStatLines: 500,
  playerCareerTotalStatLines: 1000,
  teamWeekStatLines: 48,
  teamSeasonStatLines: 650,
};
type RatingSource = {
  performanceRating?: unknown;
  performanceRatingVersion?: unknown;
  ratingPeriod?: unknown;
  performanceImpact?: unknown;
  teamWeeklyImpact?: unknown;
  teamGrade?: unknown;
  seasonType?: unknown;
  posGroup?: unknown;
  Rating?: unknown;
  ratingVersion?: unknown;
  ratingAppearances?: unknown;
  GP?: unknown;
  GS?: unknown;
  categoryImpact?: unknown;
  categoryImpactVersion?: unknown;
};

/** Weeks, splits, totals and careers store grades against their own position. */
export function hasPeriodGrade(row: RatingSource, period: string): boolean {
  return (
    row.performanceRatingVersion === PLAYER_PERIOD_GRADE_VERSION &&
    isGshlRatingPeriod(period) &&
    supportsRatingPeriod(PLAYER_PERIOD_GRADE_VERSION, period)
  );
}

/** Convert counted production to comparable NHL impact units for display.
 * The archived contribution and the player's actual starts stay intact.
 * See docs/RATINGS-VALIDATION.md for the workload calibration. */
function regularSeasonImpact(
  value: number,
  starts: number,
  position: unknown,
  season?: number | RatingSeason,
) {
  const [played, full, clubs] = ratingSchedule(season);
  const regularSeasonGames = (2 * played) / clubs;
  const calendar = value * (full / played);
  if (position === "G") {
    // One fantasy goalie slot compresses the NHL starter's volume edge. Credit
    // builds from 18 starts and holds from 28, so extra starts never lower a
    // grade. No credit for a short stint or replacement play.
    const allowance = Math.max(0, Math.min(5 * (starts - 18), 50));
    return calendar + Math.min(allowance, 1.5 * Math.max(0, value));
  }
  // Lineup limits explain missed value, not negative play.
  if (value <= 0) return calendar;
  // Restrict the correction for sparse samples and taper to the calendar
  // alone at a full workload. Compact records can omit the position.
  const weight = position === "F" ? 0.25 : position === "D" ? 0.15 : 0;
  const evidence = Math.max(0, Math.min(1, (starts - 10) / 10));
  const remaining = Math.max(0, 1 - starts / regularSeasonGames);
  return calendar * (1 + weight * evidence * remaining);
}

function numeric(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

// Whole-percentile impact thresholds from completed, counted team days.
// Continue the slope of the upper four percentiles beyond 99 so exceptional
// performances stay distinct even when they exceed the historical maximum.
function teamDayGrade(impact: number): number {
  const knots = teamDayReference.knots;
  const upper = knots.findIndex((threshold) => threshold > impact);
  if (upper === 0) return 0;
  const grade =
    upper < 0
      ? 99 + (4 * (impact - knots[99]!)) / (knots[99]! - knots[95]!)
      : upper -
        1 +
        (impact - knots[upper - 1]!) / (knots[upper]! - knots[upper - 1]!);
  return Math.round(grade * 100) / 100;
}

/** Common historical benchmark across owners/positions/seasons, distinct by period.
 * It never uses the live comparison pool or adds ratings from shorter periods. */
export function gshlPerformanceRating(
  row: RatingSource,
  period: GshlRatingPeriod,
  season?: number | RatingSeason,
): number | null {
  if (
    (period === "teamDayStatLines" ||
      period === "teamWeekStatLines" ||
      period === "teamSeasonStatLines") &&
    row.performanceRatingVersion == null &&
    (row.ratingPeriod === undefined || row.ratingPeriod === period) &&
    row.performanceRating !== undefined
  ) {
    const grade = numeric(row.performanceRating);
    return grade !== null && grade >= 0 ? grade : null;
  }
  if (
    period === "playerDayStatLines" &&
    isPlayerDayGradeVersion(row.performanceRatingVersion)
  ) {
    const grade = numeric(row.performanceRating);
    return grade !== null && grade >= 0 && grade <= 100 && numeric(row.GP) === 1
      ? grade
      : null;
  }
  if (hasPeriodGrade(row, period)) {
    const grade = numeric(row.performanceRating);
    const appearances = numeric(row.ratingAppearances) ?? numeric(row.GS);
    return grade !== null &&
      grade >= 0 &&
      grade <= 100 &&
      appearances !== null &&
      appearances > 0
      ? grade
      : null;
  }
  // Null explicitly excludes consolation-only seasons. Absent means legacy.
  if (
    (period === "teamWeekStatLines" || period === "teamSeasonStatLines") &&
    row.teamGrade !== undefined
  ) {
    const grade = numeric(row.teamGrade);
    return grade !== null && grade >= 0 ? grade : null;
  }
  const value = numeric(row.Rating);
  if (value === null) return null;
  if (row.ratingVersion === TEAM_DAY_PERCENTILE_VERSION)
    return period === "teamDayStatLines" && value >= 0 ? value : null;
  if (row.ratingVersion === GSHL_PERFORMANCE_RATING_VERSION) {
    if (
      period === "teamDayStatLines" &&
      row.categoryImpactVersion === MARKET_RATING_VERSION
    ) {
      const impact = numeric(row.categoryImpact);
      return impact === null ? null : teamDayGrade(impact);
    }
    return value >= 0 && value <= 100 ? value : null;
  }
  if (
    !isContributionVersion(row.ratingVersion) ||
    !supportsRatingPeriod(row.ratingVersion, period)
  )
    return null;
  const appearances =
    numeric(row.ratingAppearances) ??
    numeric(period === "playerDayStatLines" ? row.GP : row.GS);
  if (!(appearances !== null && appearances > 0)) return null;
  if (isTeamDayImpactVersion(row.ratingVersion)) {
    const format = Number(row.ratingVersion.slice(-4)) as TeamDayFormat;
    const [median, spread] = teamDayFormats[format];
    const knots = teamDayReference.knots;
    const delta = value - median;
    const targetSpread = knots[75]! - knots[25]!;
    // V3 scales only the first IQR above the median. Excess keeps its raw value.
    const adjusted =
      row.ratingVersion === teamDayImpactName(3, format) && delta > spread
        ? targetSpread + (delta - spread)
        : (delta * targetSpread) / spread;
    return teamDayGrade(knots[50]! + adjusted);
  }
  if (row.ratingVersion === PLAYOFF_RATING_VERSION)
    return logisticGrade(value, playoffAnchor);
  if (
    row.ratingVersion === MARKET_RATING_VERSION ||
    row.ratingVersion === MARKET_APPEARANCE_VERSION
  ) {
    if (period === "teamDayStatLines") return teamDayGrade(value);
    const impact =
      (period === "playerSplitStatLines" ||
        period === "playerTotalStatLines") &&
      row.seasonType === "RS"
        ? regularSeasonImpact(value, appearances, row.posGroup, season)
        : value;
    const anchor =
      period === "playerSplitStatLines" && row.seasonType === "RS"
        ? splitAnchor(appearances)
        : marketAnchors[period];
    return logisticGrade(impact, anchor);
  }
  const values = reference.periods[period].knots;
  if (value < values[0]!) return 0;
  if (value > values[values.length - 1]!) return 100;
  let lower = 0,
    upper = values.length;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (values[middle]! < value) lower = middle + 1;
    else upper = middle;
  }
  let end = lower;
  while (end < values.length && values[end] === value) end++;
  const position =
    end > lower
      ? (lower + end - 1) / 2
      : lower -
        1 +
        (value - values[lower - 1]!) / (values[lower]! - values[lower - 1]!);
  return Math.round((1000 * position) / (values.length - 1)) / 10;
}

type ProjectedRating<T> = Omit<
  T,
  | "Rating"
  | "averageRating"
  | "ratingVersion"
  | "ratingPeriod"
  | "categoryImpact"
  | "categoryImpactVersion"
> & {
  Rating: number | null;
  averageRating: null;
  ratingVersion: string;
  ratingPeriod: GshlRatingPeriod;
  categoryImpact: number | null;
  categoryImpactVersion: string | null;
};

/** Signed contribution for ordering equally graded performances. */
export function performanceImpact(row: RatingSource, period: GshlRatingPeriod) {
  if (
    period === "teamSeasonStatLines" &&
    (row.performanceRating !== undefined || row.teamGrade !== undefined)
  )
    return null;
  if (row.performanceImpact !== undefined)
    return numeric(row.performanceImpact);
  if (
    period === "teamWeekStatLines" &&
    (row.performanceRating !== undefined || row.teamGrade !== undefined)
  )
    return numeric(row.teamWeeklyImpact);
  if (row.categoryImpact !== undefined) return numeric(row.categoryImpact);
  return isContributionVersion(row.ratingVersion) ? numeric(row.Rating) : null;
}

/** Public rating projection. Native stats and signed contribution units stay intact. */
export function projectGshlPerformanceRating<T extends RatingSource>(
  row: T,
  period: GshlRatingPeriod,
  season?: number | RatingSeason,
): ProjectedRating<T> {
  const projected =
    row.ratingVersion === GSHL_PERFORMANCE_RATING_VERSION ||
    row.ratingVersion === TEAM_DAY_PERCENTILE_VERSION;
  const sourceVersion = projected
    ? row.categoryImpactVersion
    : row.ratingVersion;
  const Rating = gshlPerformanceRating(row, period, season);
  return {
    ...row,
    ...(period === "teamDayStatLines"
      ? {
          performanceRating: Rating,
          performanceImpact: performanceImpact(row, period),
        }
      : {}),
    categoryImpact:
      period.startsWith("team") && row.performanceRating !== undefined
        ? performanceImpact(row, period)
        : projected
          ? numeric(row.categoryImpact)
          : isContributionVersion(row.ratingVersion)
            ? numeric(row.Rating)
            : null,
    categoryImpactVersion:
      typeof sourceVersion === "string" ? sourceVersion : null,
    Rating,
    averageRating: null,
    ratingVersion:
      period === "teamDayStatLines" &&
      (sourceVersion === MARKET_RATING_VERSION ||
        isTeamDayImpactVersion(sourceVersion) ||
        row.ratingVersion === TEAM_DAY_PERCENTILE_VERSION)
        ? TEAM_DAY_PERCENTILE_VERSION
        : GSHL_PERFORMANCE_RATING_VERSION,
    ratingPeriod: period,
  };
}

/** Compact facts omit workload; nonzero signed contribution proves an appearance. */
export function compactGshlPerformanceRating(
  value: unknown,
  version: unknown,
  period: GshlRatingPeriod,
) {
  const contribution = numeric(value);
  return gshlPerformanceRating(
    {
      Rating: contribution,
      seasonType: "RS",
      ratingVersion: version,
      ratingAppearances: contribution !== null && contribution !== 0 ? 1 : 0,
    },
    // The synthetic appearance cannot establish a one-start stint.
    period === "playerSplitStatLines" && version === MARKET_RATING_VERSION
      ? "playerTotalStatLines"
      : period,
  );
}
