"use node";
import { v } from "convex/values";
import {
  rehearseStatStage,
  runHostedStatCycle,
} from "../scripts/src/hosted/stat-worker.mjs";
import { errorSummary } from "../src/lib/utils/features/health-usage";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { statCheckpoint, statSeason, statStage } from "./lib/statWorker";
import { backup, caller } from "./lib/statWorkerAccess";

const MINUTE = 60_000;
/** Actions may run 25 minutes, so start no new stage after this. */
const STAGE_START_LIMIT_MS = 10 * MINUTE;

/** Runs every stat stage that is due, then schedules the next look. */
export const cycle = internalAction({
  args: {
    season: v.object(statSeason),
    startedAt: v.number(),
    live: v.boolean(),
    checkpoint: statCheckpoint,
    failures: v.number(),
  },
  handler: async (ctx, { season, startedAt, live, checkpoint, failures }) => {
    let result: Awaited<ReturnType<typeof runHostedStatCycle>>;
    try {
      result = await runHostedStatCycle({
        caller: caller(ctx),
        season,
        checkpoint,
        apply: live,
        now: startedAt,
        deadline: startedAt + STAGE_START_LIMIT_MS,
        priorFailures: failures,
        backup: (name, text) => backup(ctx, name, text),
        save: async (next) => {
          await ctx.runMutation(internal.statWorkerState.save, {
            startedAt,
            checkpoint: next,
          });
        },
      });
    } catch (error) {
      result = {
        liveGames: false,
        complete: true,
        failures: [error instanceof Error ? error.message : "Cycle failed."],
        stages: [],
        nextAt: Date.now() + 5 * MINUTE,
      };
    }
    await ctx.runMutation(internal.statWorkerState.finish, {
      startedAt,
      nextAt: result.nextAt,
      run: {
        at: startedAt,
        ms: Date.now() - startedAt,
        live,
        liveGames: result.liveGames,
        stages: result.stages.map((stage) => ({
          ...stage,
          ...(stage.error ? { error: errorSummary(stage.error) } : {}),
        })),
        ...(result.failures.length
          ? { error: errorSummary(result.failures.join(" ")) }
          : {}),
      },
    });
    return null;
  },
});

/** Runs one stage by hand and reports what it would write. Writes nothing. */
export const rehearse = internalAction({
  args: {
    season: v.object(statSeason),
    checkpoint: statCheckpoint,
    stage: statStage,
    date: v.string(),
  },
  handler: async (ctx, args) =>
    rehearseStatStage({ caller: caller(ctx), ...args }),
});
