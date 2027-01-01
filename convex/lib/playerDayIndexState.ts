import type { MutationCtx } from "../_generated/server";
import type { PlayerDaySource } from "./types/playerDayPerformanceIndex";
import type { Id } from "../_generated/dataModel";
import { RATING_PROJECTION_REVISION } from "../../src/lib/utils/domain/rating-versions";
import { scheduleAfter } from "./scheduling";
import { internal } from "../_generated/api";

/** Restart a prepared index. The leaderboard stays unavailable until it finishes. */
export async function restartIndex(
  ctx: MutationCtx,
  source: PlayerDaySource,
  seasonId: Id<"seasons">,
) {
  const state = await ctx.db
    .query("playerDayPerformanceCoverage")
    .withIndex("by_source_season", (q) =>
      q.eq("source", source).eq("seasonId", seasonId),
    )
    .unique();
  const fresh = {
    projectionRevision: RATING_PROJECTION_REVISION,
    ready: false,
    indexedRows: 0,
    cursor: null,
    prune: "pending" as const,
  };
  if (state) await ctx.db.patch(state._id, fresh);
  else
    await ctx.db.insert("playerDayPerformanceCoverage", {
      source,
      seasonId,
      ...fresh,
    });
  await scheduleAfter(ctx, 0, internal.playerDayPerformanceIndex.batch, {
    source,
    seasonId,
    expectedCursor: null,
  });
}
