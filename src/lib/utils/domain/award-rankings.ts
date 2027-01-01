import {
  gshlPerformanceRating,
  hasPeriodGrade,
} from "./gshl-performance-rating";

const numeric = (value: unknown): number | null =>
  value === null ||
  value === undefined ||
  value === "" ||
  !Number.isFinite(Number(value))
    ? null
    : Number(value);

/** Player trophies follow the displayed grade. Stored totals keep the raw
 * contribution in Rating, which breaks ties between equal grades. */
export function playerAwardGrade(row: Record<string, unknown>) {
  return hasPeriodGrade(row, "playerTotalStatLines")
    ? gshlPerformanceRating(row, "playerTotalStatLines")
    : numeric(row.Rating);
}
