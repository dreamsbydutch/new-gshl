import type { Doc, Id } from "../_generated/dataModel";
import {
  isSnapshotTable,
  snapshotLines,
  snapshotVersion,
  type SnapshotTable,
} from "../../src/lib/utils/features/performance-snapshot";
import type { DatabaseWriter, QueryCtx } from "../_generated/server";
import { withdrawSeasonRatings } from "./nhlSeasonRatings";

export async function sourceRevision(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  table: string,
) {
  const state = await db
    .query("performanceSnapshots")
    .withIndex("by_seasonId_table", (q) =>
      q.eq("seasonId", seasonId).eq("table", table),
    )
    .unique();
  return state?.sourceRevision ?? 0;
}

/** Retire a season's leaderboard snapshot, and its published NHL grades, in the transaction that changes its
 * source rows. The next request rebuilds it. Every write to a snapshot table
 * must call this. */
export async function invalidatePerformanceSnapshot(
  db: DatabaseWriter,
  table: string,
  seasonId: unknown,
  keepPublishedNhl = false,
) {
  if (!isSnapshotTable(table) || typeof seasonId !== "string") return;
  if (table === "playerNhlStatLines" && !keepPublishedNhl)
    await withdrawSeasonRatings(db, seasonId as Id<"seasons">);
  const state = await db
    .query("performanceSnapshots")
    .withIndex("by_seasonId_table", (q) =>
      q.eq("seasonId", seasonId as Id<"seasons">).eq("table", table),
    )
    .unique();
  // Track source changes independently of leaderboard rebuilds.
  if (
    table === "playerNhlStatLines" ||
    table === "playerSplitStatLines" ||
    table === "playerTotalStatLines"
  ) {
    const sourceRevision = (state?.sourceRevision ?? 0) + 1;
    if (state) await db.patch(state._id, { status: "idle", sourceRevision });
    else
      await db.insert("performanceSnapshots", {
        seasonId: seasonId as Id<"seasons">,
        table,
        status: "idle",
        sourceRevision,
        rows: 0,
        build: 0,
        version: "",
      });
    return sourceRevision;
  }
  if (state && state.status !== "idle")
    await db.patch(state._id, { status: "idle" });
}

export async function readPerformanceColumns(
  ctx: QueryCtx,
  season: Doc<"seasons">,
  table: SnapshotTable,
  fields: readonly string[],
) {
  const snapshot = await ctx.db
    .query("performanceSnapshots")
    .withIndex("by_seasonId_table", (q) =>
      q.eq("seasonId", season._id).eq("table", table),
    )
    .unique();
  if (
    snapshot?.status !== "ready" ||
    snapshot.version !== snapshotVersion(season)
  )
    return null;
  const columns = await Promise.all(
    fields.map((name) =>
      ctx.db
        .query("performanceSnapshotColumns")
        .withIndex("by_snapshotId_name", (q) =>
          q.eq("snapshotId", snapshot._id).eq("name", name),
        )
        .unique(),
    ),
  );
  return snapshotLines(
    snapshot.rows,
    columns.filter((column) => column !== null),
  );
}
