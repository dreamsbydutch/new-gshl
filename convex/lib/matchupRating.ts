import type { DatabaseReader } from "../_generated/server";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { matchupRatings } from "../../src/lib/utils/domain/matchup-rating";
import { toUtcTimestamp } from "./timestamps";

/** Recheck in the transaction in case a preview was published after the operator read it. */
export async function checkMatchupPreview(
  db: DatabaseReader,
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  afterWeekId?: string,
) {
  for (const key of ["homeRank", "awayRank"]) {
    const rank = patch[key];
    if (rank != null && (!Number.isSafeInteger(rank) || Number(rank) < 1))
      throw Error("Invalid matchup rank");
  }
  for (const key of ["previewRating", "performanceRating"]) {
    const grade = patch[key];
    if (
      grade != null &&
      (typeof grade !== "number" || !Number.isFinite(grade) || grade < 0)
    )
      throw Error("Invalid matchup grade");
  }
  if (
    (patch.isComplete ?? current.isComplete) === false &&
    patch.performanceRating != null
  )
    throw Error("Incomplete matchup cannot have a performance grade");
  if (!Object.hasOwn(patch, "previewRating")) return;
  const prior = matchupRatings(current).previewRating;
  if (prior === null || prior === patch.previewRating) return;
  const id =
    typeof current.weekId === "string" &&
    db.normalizeId("weeks", current.weekId);
  const week = id ? await db.get(id) : null;
  const start = toUtcTimestamp(week?.startDate);
  const day =
    start === null ? null : new Date(start).toISOString().slice(0, 10);
  const today = leagueDay();
  if (!current.isComplete && day && day > today) return;
  // Only the rollover publisher can reconcile the next preview on opening day.
  if (!current.isComplete && day === today && week && afterWeekId) {
    const priorId = db.normalizeId("weeks", afterWeekId);
    const previous = priorId && (await db.get(priorId));
    if (
      previous?.seasonId === week.seasonId &&
      !previous.weeklyRefreshCompletedAt &&
      Number(previous.weekNum) + 1 === Number(week.weekNum)
    )
      return;
  }
  throw Error("Cannot change a frozen matchup preview");
}
