import reference from "./gshl-performance-rating-reference.json";

export const GSHL_PERFORMANCE_RATING_VERSION = reference.version;
export type GshlRatingPeriod = keyof typeof reference.periods;
export const MARKET_RATING_VERSION = "gshl-category-impact-v3-market-v1";
// Signed hundredths of an expected win at a 90 grade. Replacement is 50.
const fullSeasonAnchor = 183.81563645880168;
// Scale the shared calendar once. Missed and benched games still cost value.
// Ending year -> NHL games through the last GSHL RS date, full NHL games,
// club count. See RATINGS-VALIDATION.md for sources and refresh procedure.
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
const marketAnchors: Record<GshlRatingPeriod, number> = {
  playerDayStatLines: 8,
  playerWeekStatLines: 13,
  playerSplitStatLines: fullSeasonAnchor,
  playerTotalStatLines: fullSeasonAnchor,
  playerCareerSplitStatLines: 500,
  playerCareerTotalStatLines: 1000,
  teamDayStatLines: 22,
  teamWeekStatLines: 48,
  teamSeasonStatLines: 650,
};
type RatingSource = {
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

/** Convert counted production to comparable NHL impact units for display.
 * The archived contribution and the player's actual starts stay intact.
 * See docs/RATINGS-VALIDATION.md for the workload calibration. */
function regularSeasonImpact(
  value: number,
  starts: number,
  position: unknown,
  seasonYear?: number,
) {
  const schedule = seasonYear === undefined ? undefined : schedules[seasonYear];
  const [played, full, clubs] = schedule ?? [70, 82, 2];
  const regularSeasonGames = (2 * played) / clubs;
  const calendar = value * (full / played);
  if (position === "G") {
    // One fantasy goalie slot compresses the NHL starter's volume edge most
    // around 32 starts. No credit for a short stint or replacement play.
    const allowance = Math.max(
      0,
      Math.min(5 * (starts - 18), 2.5 * (60 - starts)),
    );
    return calendar + Math.min(allowance, 1.5 * Math.max(0, value));
  }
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

/** Common historical benchmark across owners/positions/seasons, distinct by period.
 * It never uses the live comparison pool or adds ratings from shorter periods. */
export function gshlPerformanceRating(
  row: RatingSource,
  period: GshlRatingPeriod,
  seasonYear?: number,
): number | null {
  const value = numeric(row.Rating);
  if (value === null) return null;
  if (row.ratingVersion === GSHL_PERFORMANCE_RATING_VERSION)
    return value >= 0 && value <= 100 ? value : null;
  if (
    typeof row.ratingVersion !== "string" ||
    !row.ratingVersion.startsWith(reference.sourceVersion)
  )
    return null;
  const appearances =
    numeric(row.ratingAppearances) ??
    numeric(period === "playerDayStatLines" ? row.GP : row.GS);
  if (!(appearances !== null && appearances > 0)) return null;
  if (row.ratingVersion === MARKET_RATING_VERSION) {
    const impact =
      (period === "playerSplitStatLines" ||
        period === "playerTotalStatLines") &&
      row.seasonType === "RS"
        ? regularSeasonImpact(value, appearances, row.posGroup, seasonYear)
        : value;
    const anchor = marketAnchors[period];
    return (
      Math.round(10000 / (1 + Math.exp((-Math.log(9) * impact) / anchor))) / 100
    );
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

/** Public rating projection. Native stats and signed contribution units stay intact. */
export function projectGshlPerformanceRating<T extends RatingSource>(
  row: T,
  period: GshlRatingPeriod,
  seasonYear?: number,
): ProjectedRating<T> {
  const projected = row.ratingVersion === GSHL_PERFORMANCE_RATING_VERSION;
  const sourceVersion = projected
    ? row.categoryImpactVersion
    : row.ratingVersion;
  return {
    ...row,
    categoryImpact: projected
      ? numeric(row.categoryImpact)
      : typeof row.ratingVersion === "string" &&
          row.ratingVersion.startsWith(reference.sourceVersion)
        ? numeric(row.Rating)
        : null,
    categoryImpactVersion:
      typeof sourceVersion === "string" ? sourceVersion : null,
    Rating: gshlPerformanceRating(row, period, seasonYear),
    averageRating: null,
    ratingVersion: GSHL_PERFORMANCE_RATING_VERSION,
    ratingPeriod: period,
  };
}

export function isGshlRatingPeriod(table: string): table is GshlRatingPeriod {
  return Object.hasOwn(reference.periods, table);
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
    period,
  );
}
