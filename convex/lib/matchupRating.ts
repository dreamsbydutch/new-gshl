import type { DatabaseReader } from "../_generated/server";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { matchupRatings } from "../../src/lib/utils/domain/matchup-rating";
import { toUtcTimestamp } from "./timestamps";

/** Recheck in the transaction in case a preview was published after the operator read it. */
export async function checkMatchupPreview(
  db: DatabaseReader,
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
) {
  if (!Object.hasOwn(patch, "previewRating")) return;
  const prior = matchupRatings(current).previewRating;
  if (prior === null || prior === patch.previewRating) return;
  const id =
    typeof current.weekId === "string" &&
    db.normalizeId("weeks", current.weekId);
  const week = id ? await db.get(id) : null;
  const start = toUtcTimestamp(week?.startDate);
  if (
    current.isComplete ||
    start === null ||
    new Date(start).toISOString().slice(0, 10) <= leagueDay()
  )
    throw Error("Cannot change a frozen matchup preview");
}
