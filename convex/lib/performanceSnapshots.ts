import type { DatabaseWriter } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { withdrawSeasonRatings } from "./nhlSeasonRatings";
import { isSnapshotTable } from "../../src/lib/utils/features/performance-snapshot";

/** Retire a season's leaderboard snapshot, and its published NHL grades, in the transaction that changes its
 * source rows. The next request rebuilds it. Every write to a snapshot table
 * must call this. */
export async function invalidatePerformanceSnapshot(
  db: DatabaseWriter,
  table: string,
  seasonId: unknown,
) {
  if (!isSnapshotTable(table) || typeof seasonId !== "string") return;
  if (table === "playerNhlStatLines")
    await withdrawSeasonRatings(db, seasonId as Id<"seasons">);
  const state = await db
    .query("performanceSnapshots")
    .withIndex("by_seasonId_table", (q) =>
      q.eq("seasonId", seasonId as Id<"seasons">).eq("table", table),
    )
    .unique();
  // An idle snapshot needs no write, so bulk updates do not contend for it.
  if (state && state.status !== "idle")
    await db.patch(state._id, { status: "idle" });
}
