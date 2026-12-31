import reference from "./gshl-performance-rating-reference.json";
import {
  type RatingSource,
  gshlPerformanceRating,
  projectGshlPerformanceRating,
} from "./gshl-performance-rating";

/** A frozen historical scale: adding a new opponent/week/season never moves it. */
export function playerWeekPerformanceRating(row: RatingSource): number | null {
  return gshlPerformanceRating(row, "playerWeekStatLines");
}

export const PLAYER_WEEK_RATING_DESCRIPTION =
  "Weekly rating / 100 compares the value of the combined starter stat line with a fixed historical player-week reference across teams and seasons. On the positional scale, 50 is replacement level, 75 is strong and 90 is elite. Daily ratings are never added. Players with no counted appearance are unrated.";

export const PLAYER_WEEK_RATING_REFERENCE_SIZE =
  reference.periods.playerWeekStatLines.sampleSize;

/** Raw contribution remains available for auditing; it is never called a rating. */
export function projectPlayerWeekRating<T extends RatingSource>(row: T) {
  return projectGshlPerformanceRating(row, "playerWeekStatLines");
}
