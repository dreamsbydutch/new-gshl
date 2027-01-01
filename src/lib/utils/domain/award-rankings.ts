import { finiteStatNumber as numeric } from "../core/data";
import {
  gshlPerformanceRating,
  hasPeriodGrade,
} from "./gshl-performance-rating";

/** Player trophies follow the displayed grade. Stored totals keep the raw
 * contribution in Rating, which breaks ties between equal grades. */
export function playerAwardGrade(row: Record<string, unknown>) {
  return hasPeriodGrade(row, "playerTotalStatLines")
    ? gshlPerformanceRating(row, "playerTotalStatLines")
    : numeric(row.Rating);
}
