import {
  gshlPerformanceRating,
  hasPeriodGrade,
  isGshlRatingPeriod,
  isMarketImpactVersion,
  isPlayerDayGradeVersion,
  requireRatingVersions,
  type RatingSeason,
} from "../../src/lib/utils/domain/gshl-performance-rating";
import { performanceNumber } from "../../src/lib/utils/features/performances";

type Row = Record<string, unknown>;
type SeasonFor = (
  row: Row,
) => Promise<RatingSeason | undefined> | RatingSeason | undefined;

// A calibrated day grade describes this line, not the market contribution.
const DAY_GRADE_STATS = [
  "GP",
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "GAA",
  "SV",
  "SVP",
  "SA",
  "SO",
  "TOI",
] as const;

function sameNumbers(stored: Row, next: Row, fields: readonly string[]) {
  return fields.every(
    (field) =>
      performanceNumber(stored[field]) === performanceNumber(next[field]),
  );
}

/**
 * Reject unregistered versions, then resolve the display grade and its version together for a contribution write.
 * Generic incoming grades are ignored: older operator adapters synthesize them.
 */
export async function withPlayerGrade(
  table: string,
  stored: Row | null,
  incoming: Row,
  seasonFor: SeasonFor,
): Promise<Row> {
  requireRatingVersions(table, incoming);
  if (!table.startsWith("player") || !isGshlRatingPeriod(table))
    return incoming;
  // Older clients may still send a duplicate of the raw Rating.
  if ("performanceValue" in incoming) {
    incoming = { ...incoming };
    delete incoming.performanceValue;
  }
  if (!isMarketImpactVersion(incoming.ratingVersion)) return incoming;
  const merged: Row = { ...stored, ...incoming };
  const day = table === "playerDayStatLines";
  const appearances =
    performanceNumber(merged.ratingAppearances) ??
    performanceNumber(day ? merged.GP : merged.GS);
  const calibrated = (row: Row) =>
    row.performanceRating !== undefined &&
    (day
      ? isPlayerDayGradeVersion(row.performanceRatingVersion) &&
        appearances === 1
      : hasPeriodGrade(row, table));
  const unchanged = (row: Row) =>
    day
      ? row.posGroup === merged.posGroup &&
        sameNumbers(row, merged, DAY_GRADE_STATS)
      : row.ratingVersion === merged.ratingVersion &&
        row.posGroup === merged.posGroup &&
        row.seasonType === merged.seasonType &&
        row.weekId === merged.weekId &&
        sameNumbers(row, merged, ["Rating", "ratingAppearances", "GS"]) &&
        (merged.posGroup !== "G" ||
          sameNumbers(row, merged, ["W", "GA", "SV", "SA", "SO", "TOI"]));
  const source = calibrated(incoming)
    ? incoming
    : stored && calibrated(stored) && unchanged(stored)
      ? stored
      : null;
  return {
    ...incoming,
    performanceRating: source
      ? source.performanceRating
      : gshlPerformanceRating(
          { ...merged, performanceRatingVersion: undefined },
          table,
          await seasonFor(merged),
        ),
    performanceRatingVersion: source
      ? source.performanceRatingVersion
      : incoming.ratingVersion,
  };
}
