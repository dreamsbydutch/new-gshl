import type { DatabaseRecord } from "../../integrations/data/records";

const empty = (v: unknown) =>
  v == null ||
  v === "" ||
  v === 0 ||
  (typeof v === "string" && /^0+(\.0+)?$/.test(v));

// A dropped or reassigned provisional day can be the only source for its old week.
// Match the old team as well as the player. Never sweep other stale aggregates.
export function supersededPlayerWeeks(
  displaced: Record<string, unknown>[],
  days: DatabaseRecord[],
  weeks: DatabaseRecord[],
) {
  return displaced.flatMap((old) => {
    if (
      old.lineupAccountingFinalized !== false ||
      !empty(old.GP) ||
      !empty(old.GS)
    )
      return [];
    const matches = (r: DatabaseRecord) =>
      r.seasonId === old.seasonId &&
      r.weekId === old.weekId &&
      r.gshlTeamId === old.gshlTeamId &&
      r.playerId === old.playerId;
    if (days.some(matches)) return [];
    const candidates = weeks.filter(matches);
    const row = candidates[0];
    if (
      candidates.length !== 1 ||
      !row ||
      typeof row.id !== "string" ||
      !row.id ||
      row.id !== row._id ||
      ![0, 1, "0", "1"].includes(row.days as number | string) ||
      row.performanceRating != null ||
      row.performanceValue != null ||
      !empty(row.Rating) ||
      !empty(row.averageRating) ||
      !empty(row.ratingAppearances)
    )
      return [];
    // One provisional acquisition can disappear along with the day it came from.
    if (!empty(row.ADD) && !(Number(row.ADD) === 1 && Number(old.ADD) === 1))
      return [];
    if (
      Object.entries(row).some(
        ([field, value]) =>
          /^[A-Z]/.test(field) && field !== "ADD" && !empty(value),
      )
    )
      return [];
    return [{ ...row, id: row.id }];
  });
}
