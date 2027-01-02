import {
  type RatingSource,
  gshlPerformanceRating,
  projectGshlPerformanceRating,
} from "./gshl-performance-rating";

/** A frozen historical scale: adding a new opponent/week/season never moves it. */
export function playerWeekPerformanceRating(row: RatingSource): number | null {
  return gshlPerformanceRating(row, "playerWeekStatLines");
}

/** Raw contribution remains available for auditing; it is never called a rating. */
export function projectPlayerWeekRating<T extends RatingSource>(row: T) {
  return projectGshlPerformanceRating(row, "playerWeekStatLines");
}
