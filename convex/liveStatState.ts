import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { liveStatCheck } from "./lib/liveStats";
import { scheduleAfter } from "./lib/scheduling";

const MINUTE = 60_000;
/** Longer than any action may run, so an expired lease is a dead check. */
const LEASE_MS = 35 * MINUTE;
const KEPT_CHECKS = 400;

const readState = (db: QueryCtx["db"]) => db.query("liveStatState").first();

/** Turns hosted checks on or off. They never write stats. */
export const configure = internalMutation({
  args: { seasonId: v.id("seasons"), enabled: v.boolean() },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.seasonId))) throw new Error("Unknown season.");
    const state = await readState(ctx.db);
    if (state) await ctx.db.replace(state._id, args);
    else await ctx.db.insert("liveStatState", args);
    if (args.enabled)
      await scheduleAfter(ctx, 0, internal.liveStatState.tick, {});
    return null;
  },
});

/**
 * Starts a check when one is due. Each check schedules its own next tick at
 * `at`; the hourly cron passes nothing and only restarts a broken chain.
 */
export const tick = internalMutation({
  args: { at: v.optional(v.number()) },
  handler: async (ctx, { at }) => {
    const state = await readState(ctx.db);
    const now = Date.now();
    if (
      !state?.enabled ||
      (at !== undefined && at !== state.nextAt) ||
      (at === undefined && (state.nextAt ?? 0) > now) ||
      (state.startedAt !== undefined && now - state.startedAt < LEASE_MS)
    )
      return false;
    await ctx.db.patch(state._id, { startedAt: now });
    await scheduleAfter(ctx, 0, internal.liveStats.check, {
      seasonId: state.seasonId,
      startedAt: now,
      matchedThrough: state.matchedThrough,
    });
    return true;
  },
});

export const finish = internalMutation({
  args: {
    startedAt: v.number(),
    nextAt: v.number(),
    matchedThrough: v.optional(v.string()),
    checks: v.array(liveStatCheck),
  },
  handler: async (ctx, { startedAt, nextAt, matchedThrough, checks }) => {
    for (const check of checks) await ctx.db.insert("liveStatChecks", check);
    const old = await ctx.db
      .query("liveStatChecks")
      .order("desc")
      .take(KEPT_CHECKS + 20);
    for (const row of old.slice(KEPT_CHECKS)) await ctx.db.delete(row._id);
    const state = await readState(ctx.db);
    // A replaced or expired check must not move the newer one's progress.
    if (state?.startedAt !== startedAt) return null;
    await ctx.db.patch(state._id, {
      startedAt: undefined,
      nextAt,
      matchedThrough: matchedThrough ?? state.matchedThrough,
    });
    if (state.enabled)
      await scheduleAfter(
        ctx,
        Math.max(0, nextAt - Date.now()),
        internal.liveStatState.tick,
        { at: nextAt },
      );
    return null;
  },
});

export const report = internalQuery({
  args: {},
  handler: async (ctx) => ({
    state: await readState(ctx.db),
    checks: await ctx.db.query("liveStatChecks").order("desc").take(50),
  }),
});
