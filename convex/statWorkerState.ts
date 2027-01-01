import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { scheduleAfter } from "./lib/scheduling";
import {
  statCheckpoint,
  statSeason,
  statWorkerBackupFields,
  statWorkerMode,
  statWorkerRunFields,
} from "./lib/statWorker";
import { recordWorkerReport } from "./lib/workerReport";

const MINUTE = 60_000;
/** Longer than any action may run, so an expired lease is a dead cycle. */
const LEASE_MS = 30 * MINUTE;
const KEPT_RUNS = 400;

const readState = (db: QueryCtx["db"]) => db.query("statWorkerState").first();

/**
 * Sets the season and mode. Going live needs the real checkpoint, because a
 * practice one claims work that was never written.
 */
export const configure = internalMutation({
  args: {
    ...statSeason,
    mode: statWorkerMode,
    checkpoint: v.optional(statCheckpoint),
  },
  handler: async (ctx, { checkpoint, ...args }) => {
    if (!(await ctx.db.get(args.seasonId))) throw new Error("Unknown season.");
    const state = await readState(ctx.db);
    if (args.mode === "live" && state?.mode !== "live" && !checkpoint)
      throw new Error("Going live needs the current worker's checkpoint.");
    const next = {
      ...args,
      checkpoint: checkpoint ?? state?.checkpoint ?? {},
      failures: 0,
    };
    // Clearing `startedAt` makes a cycle already running stop at its next save.
    if (state) await ctx.db.replace(state._id, next);
    else await ctx.db.insert("statWorkerState", next);
    if (args.mode !== "off")
      await scheduleAfter(ctx, 0, internal.statWorkerState.tick, {});
    return null;
  },
});

/** Stops or resumes the worker without touching its progress. */
export const setMode = internalMutation({
  args: { mode: statWorkerMode },
  handler: async (ctx, { mode }) => {
    const state = await readState(ctx.db);
    if (!state) throw new Error("Configure the stat worker first.");
    if (mode === "live" && state.mode === "practice")
      throw new Error("Use configure with a real checkpoint to go live.");
    await ctx.db.patch(state._id, {
      mode,
      startedAt: undefined,
      nextAt: undefined,
    });
    if (mode !== "off")
      await scheduleAfter(ctx, 0, internal.statWorkerState.tick, {});
    return null;
  },
});

/**
 * Starts a cycle when one is due. Each cycle schedules its own next tick at
 * `at`; the cron passes nothing and only restarts a broken chain.
 */
export const tick = internalMutation({
  args: { at: v.optional(v.number()) },
  handler: async (ctx, { at }) => {
    const state = await readState(ctx.db);
    const now = Date.now();
    if (
      !state ||
      state.mode === "off" ||
      (at !== undefined && at !== state.nextAt) ||
      (at === undefined && (state.nextAt ?? 0) > now) ||
      (state.startedAt !== undefined && now - state.startedAt < LEASE_MS)
    )
      return false;
    await ctx.db.patch(state._id, { startedAt: now });
    const { seasonId, leagueId, startDate, endDate, nhlEndDate } = state;
    await scheduleAfter(ctx, 0, internal.statWorker.cycle, {
      season: { seasonId, leagueId, startDate, endDate, nhlEndDate },
      startedAt: now,
      live: state.mode === "live",
      checkpoint: state.checkpoint,
      failures: state.failures,
    });
    return true;
  },
});

/** Keeps progress after a stage. Throws when this cycle has been replaced. */
export const save = internalMutation({
  args: { startedAt: v.number(), checkpoint: statCheckpoint },
  handler: async (ctx, { startedAt, checkpoint }) => {
    const state = await readState(ctx.db);
    if (state?.startedAt !== startedAt)
      throw new Error("This stat cycle was stopped or replaced.");
    await ctx.db.patch(state._id, { checkpoint });
    return null;
  },
});

export const finish = internalMutation({
  args: {
    startedAt: v.number(),
    nextAt: v.number(),
    run: v.object(statWorkerRunFields),
  },
  handler: async (ctx, { startedAt, nextAt, run }) => {
    if (run.stages.length || run.error) {
      await ctx.db.insert("statWorkerRuns", run);
      const old = await ctx.db
        .query("statWorkerRuns")
        .withIndex("by_creation_time")
        .take(KEPT_RUNS + 1);
      if (old.length > KEPT_RUNS) await ctx.db.delete(old[0]!._id);
    }
    const state = await readState(ctx.db);
    // A replaced or expired cycle must not move the newer one's progress.
    if (state?.startedAt !== startedAt) return null;
    await ctx.db.patch(state._id, {
      startedAt: undefined,
      nextAt,
      failures: run.error ? state.failures + 1 : 0,
    });
    if (run.live)
      await recordWorkerReport(ctx.db, {
        status: run.error ? "failed" : "success",
        startedAt,
        liveGames: run.liveGames,
        error: run.error,
      });
    if (state.mode !== "off")
      await scheduleAfter(
        ctx,
        Math.max(0, nextAt - Date.now()),
        internal.statWorkerState.tick,
        { at: nextAt },
      );
    return null;
  },
});

export const recordBackup = internalMutation({
  args: statWorkerBackupFields,
  handler: async (ctx, args) => {
    await ctx.db.insert("statWorkerBackups", args);
    return null;
  },
});

export const report = internalQuery({
  args: {},
  handler: async (ctx) => ({
    state: await readState(ctx.db),
    runs: await ctx.db.query("statWorkerRuns").order("desc").take(30),
  }),
});
