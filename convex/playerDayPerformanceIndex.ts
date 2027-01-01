import { RATING_PROJECTION_REVISION } from "../src/lib/utils/domain/rating-versions";
import { scheduleAfter } from "./lib/scheduling";
import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireServerSecret } from "./lib/auth";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import { restartIndex } from "./lib/playerDayIndexState";

const scope = {
  source: v.union(
    v.literal("playerDayStatLines"),
    v.literal("playerDayHighlights"),
  ),
  seasonId: v.id("seasons"),
};

/** Operator-only index build. Never invoked by a leaderboard read. */
export const prepare = mutation({
  args: {
    ...scope,
    serverSecret: v.string(),
    apply: v.optional(v.boolean()),
    rebuild: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const state = await ctx.db
      .query("playerDayPerformanceCoverage")
      .withIndex("by_source_season", (q) =>
        q.eq("source", args.source).eq("seasonId", args.seasonId),
      )
      .unique();
    const rebuild =
      args.rebuild === true ||
      (!!state && state.projectionRevision !== RATING_PROJECTION_REVISION);
    if (!args.apply)
      return {
        ready: !!state?.ready && !rebuild,
        indexedRows: state?.indexedRows ?? 0,
        wouldStart: rebuild || !state?.ready,
      };
    if (state?.ready && !rebuild)
      return { ready: true, indexedRows: state.indexedRows, wouldStart: false };
    if (!(await ctx.db.get(args.seasonId))) throw new Error("Season not found");
    if (rebuild) {
      await restartIndex(ctx, args.source, args.seasonId);
      return { ready: false, indexedRows: 0, wouldStart: true };
    }
    if (!state)
      await ctx.db.insert("playerDayPerformanceCoverage", {
        source: args.source,
        seasonId: args.seasonId,
        projectionRevision: RATING_PROJECTION_REVISION,
        ready: false,
        indexedRows: 0,
        cursor: null,
      });
    await scheduleAfter(ctx, 0, internal.playerDayPerformanceIndex.batch, {
      source: args.source,
      seasonId: args.seasonId,
      expectedCursor: state?.cursor ?? null,
    });
    return {
      ready: false,
      indexedRows: state?.indexedRows ?? 0,
      wouldStart: true,
    };
  },
});

export const batch = internalMutation({
  args: { ...scope, expectedCursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const state = await ctx.db
      .query("playerDayPerformanceCoverage")
      .withIndex("by_source_season", (q) =>
        q.eq("source", args.source).eq("seasonId", args.seasonId),
      )
      .unique();
    // Duplicate/resumed scheduled work cannot advance a cursor twice.
    if (!state || state.ready || state.cursor !== args.expectedCursor) return;
    if (state.prune === "active") {
      const result = await ctx.db
        .query("playerDayPerformanceIndex")
        .withIndex("by_source_seasonId_date", (q) =>
          q.eq("source", args.source).eq("seasonId", args.seasonId),
        )
        .paginate({ cursor: state.cursor, numItems: 100 });
      for (const row of result.page) {
        const id = ctx.db.normalizeId(args.source, row.sourceId);
        if (!id || !(await ctx.db.get(id))) await ctx.db.delete(row._id);
      }
      await ctx.db.patch(state._id, {
        cursor: result.continueCursor,
        ready: result.isDone,
        ...(result.isDone ? { prune: undefined } : {}),
      });
      if (!result.isDone)
        await scheduleAfter(ctx, 0, internal.playerDayPerformanceIndex.batch, {
          ...args,
          expectedCursor: result.continueCursor,
        });
      return;
    }
    const result = await ctx.db
      .query(args.source)
      .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
      .paginate({ cursor: state.cursor, numItems: 100 });
    for (const row of result.page)
      await syncPlayerDayPerformanceIndex(ctx.db, args.source, row._id, row);
    const startPrune = result.isDone && state.prune === "pending";
    const cursor = startPrune ? null : result.continueCursor;
    await ctx.db.patch(state._id, {
      cursor,
      indexedRows: state.indexedRows + result.page.length,
      ready: result.isDone && !startPrune,
      ...(startPrune ? { prune: "active" as const } : {}),
    });
    if (!result.isDone || startPrune)
      await scheduleAfter(ctx, 0, internal.playerDayPerformanceIndex.batch, {
        ...args,
        expectedCursor: cursor,
      });
  },
});
