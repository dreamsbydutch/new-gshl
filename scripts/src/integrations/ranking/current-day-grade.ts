import pools from "../../runtime/player-day-reference-2027.json";
import { createDayMarket } from "../../runtime/player-day-grade";
import { playedDay } from "../../domains/ranking/player-day-grade";
import type { DatabaseRecord } from "../data/records";
import { PLAYER_DAY_GRADE_VERSION } from "../../../../src/lib/utils/domain/gshl-performance-rating";

// The same frozen 2024–26 reference serves the backfill and scheduled writes.
const references = new Map([[2027, createDayMarket(2027).scorer(pools)]]);

export function currentDayFields(row: DatabaseRecord, year = 2027) {
  // Historical grades have separately published retro references.
  if (year < 2027) return {};
  const currentDayGrade = references.get(year);
  if (!currentDayGrade) throw Error("Missing player day reference for " + year);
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
    performanceRating: day ? currentDayGrade(day).grade : null,
    performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
  };
}
