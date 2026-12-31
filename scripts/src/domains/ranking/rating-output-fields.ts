import { daySourceRevision } from "../../../../src/lib/utils/domain/lineup";
import {
  isPlayerDayGradeVersion,
  PLAYER_PERIOD_GRADE_VERSION,
  GOALIE_WEEK_GRADE_VERSION,
  requireContributionVersion,
} from "../../../../src/lib/utils/domain/gshl-performance-rating";
import type { DatabaseRecord } from "../../integrations/data/records";

/** A rating-only write must carry the units and average from the same calculation. */
export function ratingOutputFields(row: DatabaseRecord): DatabaseRecord {
  const rating = row.Rating === "" || row.Rating == null ? 0 : row.Rating;
  if (!requireContributionVersion(row.ratingVersion)) return { Rating: rating };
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
    ...((isPlayerDayGradeVersion(row.performanceRatingVersion) &&
      row.ratingAppearances === 1) ||
    row.performanceRatingVersion === PLAYER_PERIOD_GRADE_VERSION ||
    row.performanceRatingVersion === GOALIE_WEEK_GRADE_VERSION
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

export function changedDayRatings(
  originals: ReadonlyMap<string, DatabaseRecord>,
  rows: readonly DatabaseRecord[],
) {
  return rows.flatMap((row) => {
    const id = String(row._id ?? row.id ?? "");
    const before = originals.get(id);
    if (!id || !before) throw Error("Missing canonical player day source");
    const patch = ratingOutputFields(row);
    if (Object.keys(patch).every((key) => Object.is(before[key], patch[key])))
      return [];
    return [{ id, patch, expectedSource: daySourceRevision(before) }];
  });
}
