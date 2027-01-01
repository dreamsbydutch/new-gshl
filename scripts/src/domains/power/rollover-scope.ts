import type { DatabaseRecord } from "../../integrations/data/records";
import { matchupRatings } from "../../../../src/lib/utils/domain/matchup-rating";

/** Rollover may publish new entering snapshots, never rewrite the ended week. */
export function scopePowerRolloverUpdates(
  afterWeekId: string,
  weeks: readonly DatabaseRecord[],
  matchups: readonly DatabaseRecord[],
  updates: { weekUpdates: DatabaseRecord[]; matchupUpdates: DatabaseRecord[] },
) {
  const boundary = weeks.find((week) => String(week.id) === afterWeekId);
  if (!boundary || !Number.isFinite(Number(boundary.weekNum)))
    throw new Error("Power rollover boundary week is unavailable");
  const future = new Set(
    weeks
      .filter(
        (week) =>
          !week.weeklyRefreshCompletedAt &&
          Number(week.weekNum) > Number(boundary.weekNum),
      )
      .map((week) => String(week.id)),
  );
  const knownWeeks = new Set(weeks.map((week) => String(week.id)));
  const games = new Map(matchups.map((row) => [String(row.id), row]));
  if (
    updates.weekUpdates.some((row) => !knownWeeks.has(String(row.weekId))) ||
    updates.matchupUpdates.some((row) => !games.has(String(row.id)))
  )
    throw new Error("Power rollover update has an unknown week or matchup");
  return {
    weekUpdates: updates.weekUpdates.filter((row) =>
      future.has(String(row.weekId)),
    ),
    matchupUpdates: updates.matchupUpdates.flatMap((row) => {
      const game = games.get(String(row.id))!;
      const week = String(game.weekId);
      if (future.has(week)) return [row];
      if (
        week !== afterWeekId ||
        (typeof row.performanceRating !== "number" &&
          !(row.performanceRating === null && game.performanceRating != null))
      )
        return [];
      // Preserve the original entering preview, including legacy numeric strings and zero.
      const previewRating =
        matchupRatings(game).previewRating ?? row.previewRating;
      return [
        { id: row.id, previewRating, performanceRating: row.performanceRating },
      ];
    }),
  };
}
