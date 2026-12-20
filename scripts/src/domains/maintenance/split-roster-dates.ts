import type { DatabaseRecord } from "@gshl-lib/data/records";
import {
  buildWeekTypeMap,
  splitRosterDates,
} from "../aggregation/season-stat-aggregation";

export function planSplitRosterDates(
  seasonId: string,
  days: Iterable<DatabaseRecord>,
  weeks: DatabaseRecord[],
  splits: DatabaseRecord[],
) {
  const phases = buildWeekTypeMap(weeks, seasonId);
  function* checkedDays() {
    for (const day of days) {
      if (
        day.seasonId !== seasonId ||
        !phases.has(String(day.weekId)) ||
        !day.playerId ||
        !day.gshlTeamId ||
        !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date))
      )
        throw Error(
          "Archived roster day has an invalid season, week, identity or date",
        );
      yield day;
    }
  }
  const dates = splitRosterDates(checkedDays(), phases);
  const updates: { id: string; lastRosterDate: string }[] = [];
  const seen = new Set<string>();
  let unchanged = 0,
    unmatched = 0,
    conflicts = 0;
  for (const split of splits) {
    const key = [split.playerId, split.gshlTeamId, split.seasonType].join("|");
    const id = split._id ?? split.id;
    if (
      split.seasonId !== seasonId ||
      typeof id !== "string" ||
      !id ||
      seen.has(key)
    )
      throw Error("Invalid or duplicate season split");
    seen.add(key);
    const lastRosterDate = dates.get(key);
    if (!lastRosterDate) {
      unmatched++;
      continue;
    }
    dates.delete(key);
    if (split.lastRosterDate === lastRosterDate) unchanged++;
    else if (split.lastRosterDate) conflicts++;
    else updates.push({ id, lastRosterDate });
  }
  return {
    updates,
    unchanged,
    unmatched,
    conflicts,
    missingSplits: dates.size,
  };
}
