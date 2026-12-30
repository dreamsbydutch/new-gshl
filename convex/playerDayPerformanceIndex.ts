import { scheduleAfter } from "./lib/scheduling";
import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireServerSecret } from "./lib/auth";
import {
  playerDayScores,
  syncPlayerDayPerformanceIndex,
} from "./lib/playerDayPerformanceIndex";
import { PLAYER_DAY_GRADE_VERSION } from "../src/lib/utils/domain/gshl-performance-rating";

export const refreshGrades = mutation({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    ids: v.array(v.id("playerDayStatLines")),
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (
      !args.ids.length ||
      args.ids.length > 100 ||
      new Set(args.ids).size !== args.ids.length
    )
      throw Error("Expected 1–100 unique player days");
    let changed = 0;
    for (const id of args.ids) {
      const row = await ctx.db.get(id);
      if (
        row?.seasonId !== args.seasonId ||
        row.performanceRatingVersion !== PLAYER_DAY_GRADE_VERSION
      )
        throw Error("Unexpected player-day grade scope");
      const index = await ctx.db
        .query("playerDayPerformanceIndex")
        .withIndex("by_sourceId", (q) => q.eq("sourceId", id))
        .unique();
      if (
        index?.source !== "playerDayStatLines" ||
        index.seasonId !== args.seasonId
      )
        throw Error("Missing player-day index");
      const Rating = playerDayScores(row).Rating;
      if (!Number.isFinite(Rating)) throw Error("Invalid display grade");
      if (index.scores.Rating !== Rating) {
        if (args.apply)
          await ctx.db.patch(index._id, {
            scores: { ...index.scores, Rating },
          });
        changed++;
      }
    }
    return { checked: args.ids.length, changed };
  },
});

const scope = {
  source: v.union(
    v.literal("playerDayStatLines"),
    v.literal("playerDayHighlights"),
  ),
  seasonId: v.id("seasons"),
};

/** Operator-only, additive index build. Never invoked by a leaderboard read. */
export const prepare = mutation({
  args: { ...scope, serverSecret: v.string(), apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const state = await ctx.db
      .query("playerDayPerformanceCoverage")
      .withIndex("by_source_season", (q) =>
        q.eq("source", args.source).eq("seasonId", args.seasonId),
      )
      .unique();
    if (!args.apply)
      return {
        ready: state?.ready ?? false,
        indexedRows: state?.indexedRows ?? 0,
        wouldStart: !state?.ready,
      };
    if (state?.ready)
      return { ready: true, indexedRows: state.indexedRows, wouldStart: false };
    if (!(await ctx.db.get(args.seasonId))) throw new Error("Season not found");
    if (!state)
      await ctx.db.insert("playerDayPerformanceCoverage", {
        source: args.source,
        seasonId: args.seasonId,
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
    const result = await ctx.db
      .query(args.source)
      .withIndex("by_seasonId", (q) => q.eq("seasonId", args.seasonId))
      .paginate({ cursor: state.cursor, numItems: 100 });
    for (const row of result.page)
      await syncPlayerDayPerformanceIndex(ctx.db, args.source, row._id, row);
    await ctx.db.patch(state._id, {
      cursor: result.continueCursor,
      indexedRows: state.indexedRows + result.page.length,
      ready: result.isDone,
    });
    if (!result.isDone)
      await scheduleAfter(ctx, 0, internal.playerDayPerformanceIndex.batch, {
        ...args,
        expectedCursor: result.continueCursor,
      });
  },
});
