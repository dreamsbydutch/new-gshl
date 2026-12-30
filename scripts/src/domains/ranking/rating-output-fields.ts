import {
  PLAYER_DAY_GRADE_VERSION,
  PLAYER_PERIOD_GRADE_VERSION,
} from "../../../../src/lib/utils/domain/gshl-performance-rating";
import type { DatabaseRecord } from "../../integrations/data/records";

/** A rating-only write must carry the units and average from the same calculation. */
export function ratingOutputFields(row: DatabaseRecord): DatabaseRecord {
  const rating = row.Rating === "" || row.Rating == null ? 0 : row.Rating;
  if (!String(row.ratingVersion ?? "").startsWith("gshl-category-impact-v3"))
    return { Rating: rating };
  if (
    typeof rating !== "number" ||
    !Number.isFinite(rating) ||
    typeof row.averageRating !== "number" ||
    !Number.isFinite(row.averageRating) ||
    typeof row.ratingAppearances !== "number" ||
    !Number.isSafeInteger(row.ratingAppearances) ||
    row.ratingAppearances < 0 ||
    (row.ratingAppearances === 0 && (rating !== 0 || row.averageRating !== 0))
  )
    throw Error(
      "Versioned contribution requires complete finite rating metadata",
    );
  return {
    ...((row.performanceRatingVersion === PLAYER_DAY_GRADE_VERSION &&
      row.ratingAppearances === 1) ||
    row.performanceRatingVersion === PLAYER_PERIOD_GRADE_VERSION
      ? {
          performanceRating: row.performanceRating,
          performanceRatingVersion: row.performanceRatingVersion,
        }
      : {}),
    Rating: rating,
    averageRating: row.averageRating,
    ratingVersion: row.ratingVersion,
    ratingAppearances: row.ratingAppearances,
  };
}
