import pools from "../../../../src/lib/ratings/player-day-reference-2027.json";
import { calculateRating, createDayMarket } from "../../../../src/lib/ratings";
import { playedDay } from "../../domains/ranking/player-day-grade";
import type { DatabaseRecord } from "../data/records";
import { PLAYER_DAY_GRADE_VERSION } from "../../../../src/lib/utils/domain/gshl-performance-rating";

// The same frozen 2024–26 reference serves the backfill and scheduled writes.
export const currentDayGrade = createDayMarket(2027).scorer(pools);
const dayGrades = new Map([[2027, currentDayGrade]]);

export function currentDayFields(row: DatabaseRecord, year = 2027) {
  const score = dayGrades.get(year);
  if (!score && year < 2027) return {};
  if (!score)
    throw Error(`Missing calibrated player-day reference for ${year}`);
  if (Number(row.GP) !== 1) return {};
  let day;
  try {
    day = playedDay(row);
  } catch (error) {
    // A disputed source line cannot receive a new calibrated grade.
    if (
      !(error instanceof Error) ||
      !/^(Inconsistent (goalie|skater) line|Missing or invalid daily )/.test(
        error.message,
      )
    )
      throw error;
    return {
      performanceRating: null,
      performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
    };
  }
  return {
    performanceRating: day
      ? calculateRating({ kind: "player-day", year, day }).grade
      : null,
    performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
  };
}
