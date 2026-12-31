import { computePlayerDayLineupFlags } from "../src/lib/utils/domain/lineup-accounting";
import { leagueDay } from "../src/lib/utils/core/league-day";
import { scheduleAfter } from "./lib/scheduling";
import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion, @typescript-eslint/no-base-to-string */
import {
  internalActionGeneric,
  internalMutationGeneric,
  makeFunctionReference,
  type FunctionReference,
} from "convex/server";
import { v } from "convex/values";
import {
  ACTIVE_REFRESH_STAGES,
  canonicalJobName,
  isExternalJob,
} from "./jobCatalog";
import {
  queueJob,
  isActiveJob,
  emptyJobProgress,
  prepareJob,
  finishJob,
  waitForExternalJob,
} from "./lib/jobLifecycle";
import { internalMutation } from "./_generated/server";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { refreshActiveRoster } from "./lib/activeRoster";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import {
  calculatePlayerAwards,
  calculateTeamAwards,
} from "./awardCalculations";

const mutationRef = (name: string) =>
  makeFunctionReference<"mutation">(name) as unknown as FunctionReference<
    "mutation",
    "internal",
    Record<string, unknown>,
    unknown
  >;
const actionRef = (name: string) =>
  makeFunctionReference<"action">(name) as unknown as FunctionReference<
    "action",
    "internal",
    Record<string, unknown>,
    unknown
  >;
const runner = actionRef("jobRunner:run");
const BATCH_SIZE = 100;

type Progress = {
  processed: number;
  inserted: number;
  updated: number;
  deleted: number;
  unchanged: number;
  skipped: number;
};

const emptyProgress = emptyJobProgress;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const prepare = internalMutation({
  args: { runId: v.id("jobRuns") },
  handler: (ctx, args) => prepareJob(ctx, args.runId),
});

export const processActiveRoster = internalMutation({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (run?.jobName !== "active-roster-refresh")
      throw new Error("Invalid roster refresh run");
    if (run.status !== "running") return { cancelled: true };
    const jobArgs = asRecord(run.args);
    const result = await refreshActiveRoster(ctx, {
      apply: run.apply,
      seasonId:
        typeof jobArgs.seasonId === "string" ? jobArgs.seasonId : undefined,
      now: Date.now(),
    });
    await ctx.db.patch(run._id, {
      progress: {
        ...emptyProgress(),
        processed: result.processed,
        updated: result.updated,
        unchanged: result.unchanged,
      },
      heartbeatAt: Date.now(),
    });
    return { cancelled: false, ...result };
  },
});

export const appendEvent = internalMutationGeneric({
  args: {
    runId: v.id("jobRuns"),
    level: v.union(
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error"),
    ),
    message: v.string(),
    data: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("jobEvents", { ...args, createdAt: Date.now() });
    const events = await ctx.db
      .query("jobEvents")
      .withIndex("by_runId_createdAt", (q) => q.eq("runId", args.runId))
      .order("desc")
      .take(251);
    for (const event of events.slice(250)) await ctx.db.delete(event._id);
  },
});

export const finish = internalMutation({
  args: {
    runId: v.id("jobRuns"),
    status: v.union(
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("cancelled"),
    ),
    result: v.optional(v.any()),
    error: v.optional(v.string()),
  },
  handler: (ctx, args) => finishJob(ctx, args),
});

function targetTable(jobName: string) {
  switch (jobName) {
    case "season-stat-aggregation":
      return "playerDayStatLines";
    case "player-rating-rebuild":
      return "playerTotalStatLines";
    case "team-rating-rebuild":
      return "teamSeasonStatLines";
    case "power-rating-rebuild":
      return "teamWeekStatLines";
    case "standings-backfill":
      return "matchups";
    case "lineup-recalculation":
      return "playerDayStatLines";
    default:
      return null;
  }
}

export const processNativeBatch = internalMutationGeneric({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) throw new Error("Run not found");
    if (run.status === "cancelling") return { cancelled: true, done: true };
    const table = targetTable(run.jobName);
    if (!table) throw new Error(`No native processor for ${run.jobName}`);
    const jobArgs = asRecord(run.args);
    const seasonId =
      typeof jobArgs.seasonId === "string" ? jobArgs.seasonId : undefined;
    const base = ctx.db.query(table as never);
    const lineup = run.jobName === "lineup-recalculation";
    if (lineup && !seasonId) throw Error("Lineup accounting requires a season");
    if (
      lineup &&
      [
        "teamId",
        "gshlTeamId",
        "date",
        "matchupId",
        "weekIds",
        "teamIds",
        "startDate",
        "endDate",
      ].some((key) => jobArgs[key] != null)
    )
      throw Error("Native lineup accounting supports only seasonId and weekId");
    const weekId = lineup && jobArgs.weekId;
    if (
      lineup &&
      weekId !== undefined &&
      (typeof weekId !== "string" || !weekId)
    )
      throw Error("Invalid lineup week");
    const scoped =
      weekId && seasonId
        ? base.withIndex("by_weekId" as never, (q) =>
            q.eq("weekId" as never, weekId),
          )
        : seasonId
          ? base.withIndex("by_seasonId" as never, (q) =>
              q.eq("seasonId" as never, seasonId),
            )
          : base;
    const page = await scoped.paginate({
      cursor: run.cursor ?? null,
      numItems: BATCH_SIZE,
    });
    const progress = {
      ...emptyProgress(),
      ...asRecord(run.progress),
    } as Progress;
    let updated = 0;
    let unchanged = 0;
    for (const raw of page.page) {
      const row = raw as Record<string, unknown> & { _id: string };
      if (run.jobName === "lineup-recalculation") {
        if (row.seasonId !== seasonId)
          throw Error("Lineup week does not belong to season");
        const next = computePlayerDayLineupFlags(row);
        const changed =
          String(row.MS ?? "") !== next.MS || String(row.BS ?? "") !== next.BS;
        if (changed && run.apply) {
          await ctx.db.patch(row._id as never, next as never);
          await syncPlayerDayPerformanceIndex(ctx.db as never, table, row._id, {
            ...row,
            ...next,
          });
        }
        if (changed) updated += 1;
        else unchanged += 1;
      } else {
        // Calculation migrations use this indexed scan as their bounded source
        // transaction. Until parity is approved, the scan reports rows without
        // mutating league tables, preserving the legacy commands for comparison.
        unchanged += 1;
      }
    }
    const nextProgress: Progress = {
      ...progress,
      processed: progress.processed + page.page.length,
      updated: progress.updated + updated,
      unchanged: progress.unchanged + unchanged,
    };
    await ctx.db.patch(args.runId, {
      cursor: page.isDone ? undefined : page.continueCursor,
      progress: nextProgress,
      heartbeatAt: Date.now(),
    });
    await ctx.db.insert("jobEvents", {
      runId: args.runId,
      level: "debug",
      message: `Processed ${page.page.length} ${table} rows`,
      data: {
        cursor: page.isDone ? null : page.continueCursor,
        progress: nextProgress,
      },
      createdAt: Date.now(),
    });
    return { done: page.isDone, cancelled: false, progress: nextProgress };
  },
});

export const processAwardsBackfill = internalMutationGeneric({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) throw new Error("Run not found");
    if (run.status === "cancelling") return { cancelled: true };
    const jobArgs = asRecord(run.args);
    const requestedSeasonId =
      typeof jobArgs.seasonId === "string" ? jobArgs.seasonId : undefined;
    const allSeasons = selectSeasonScope(
      await ctx.db.query("seasons" as never).collect(),
    );
    const today = leagueDay();
    const isActiveSeasonPipeline = run.mode === "pipeline";
    const seasons = requestedSeasonId
      ? allSeasons.filter(
          (season) =>
            String(season._id) === requestedSeasonId ||
            String(season.legacyId ?? "") === requestedSeasonId,
        )
      : isActiveSeasonPipeline
        ? allSeasons.filter((season) => {
            const startDate = utcTimestampToDateKey(season.startDate);
            const endDate = utcTimestampToDateKey(season.endDate);
            return (
              startDate !== null &&
              endDate !== null &&
              startDate <= today &&
              today <= endDate
            );
          })
        : allSeasons.filter((season) => {
            const endDate = utcTimestampToDateKey(season.endDate);
            return endDate !== null && endDate < today;
          });
    if (seasons.length === 0) {
      throw new Error(
        requestedSeasonId
          ? `Season ${requestedSeasonId} was not found`
          : isActiveSeasonPipeline
            ? "No active season was found"
            : "No completed seasons were found",
      );
    }

    const [franchises, conferences] = await Promise.all([
      ctx.db.query("franchises" as never).collect(),
      ctx.db.query("conferences" as never).collect(),
    ]);
    const totals = emptyProgress();
    let teamAwardsChanged = false;
    const summaries: Array<Record<string, unknown>> = [];
    const now = Date.now();

    for (const season of seasons) {
      const seasonId = String(season._id);
      const [
        teamSeasonRows,
        playerTotalRows,
        teams,
        matchups,
        weeks,
        existingTeamAwards,
        existingPlayerAwards,
      ] = await Promise.all([
        ctx.db
          .query("teamSeasonStatLines" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("playerTotalStatLines" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("teams" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("matchups" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("weeks" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("teamAwards" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
        ctx.db
          .query("playerAwards" as never)
          .withIndex("by_seasonId" as never, (q) =>
            q.eq("seasonId" as never, seasonId),
          )
          .collect(),
      ]);
      const calculatedTeamAwards = calculateTeamAwards({
        seasonId,
        seasonLegacyId:
          typeof season.legacyId === "string" ? season.legacyId : undefined,
        teamSeasonRows,
        teams,
        franchises,
        conferences,
        matchups,
        weeks,
      });
      const calculatedPlayerAwards = calculatePlayerAwards({
        seasonId,
        seasonLegacyId:
          typeof season.legacyId === "string" ? season.legacyId : undefined,
        playerTotalRows,
      });
      const existingTeamByKey = new Map(
        existingTeamAwards.map((award) => [
          `${String(award.award)}|${String(award.ownerId ?? "")}`,
          award,
        ]),
      );
      const incomingTeamKeys = new Set<string>();
      let inserted = 0;
      let updated = 0;
      let unchanged = 0;
      for (const award of calculatedTeamAwards) {
        const key = `${award.award}|${award.ownerId}`;
        incomingTeamKeys.add(key);
        const existing = existingTeamByKey.get(key);
        if (!existing) {
          inserted += 1;
          if (run.apply) {
            await ctx.db.insert(
              "teamAwards" as never,
              {
                ...award,
                createdAt: now,
                updatedAt: now,
              } as never,
            );
          }
          continue;
        }
        const changed =
          JSON.stringify(existing.nomineeIds ?? []) !==
            JSON.stringify(award.nomineeIds) || existing.teamId !== undefined;
        if (!changed) {
          unchanged += 1;
          continue;
        }
        updated += 1;
        if (run.apply) {
          await ctx.db.patch(
            existing._id as never,
            {
              ownerId: award.ownerId,
              nomineeIds: award.nomineeIds,
              teamId: undefined,
              updatedAt: now,
            } as never,
          );
        }
      }
      const deletedTeamRows = existingTeamAwards.filter(
        (award) =>
          !incomingTeamKeys.has(
            `${String(award.award)}|${String(award.ownerId ?? "")}`,
          ),
      );
      if (run.apply) {
        for (const award of deletedTeamRows) {
          await ctx.db.delete(award._id as never);
        }
      }

      if (inserted || updated || deletedTeamRows.length)
        teamAwardsChanged = true;
      const managedPlayerAwards = new Set([
        "crosby",
        "lidstrom",
        "brodeur",
        "gretzky",
        "ovechkin",
        "firstAS",
        "secondAS",
        "playoffAS",
        "connSmythe",
      ]);
      const existingManagedPlayerAwards = existingPlayerAwards.filter((award) =>
        managedPlayerAwards.has(String(award.award)),
      );
      const existingPlayerByKey = new Map(
        existingManagedPlayerAwards.map((award) => [
          `${String(award.award)}|${String(award.playerId)}`,
          award,
        ]),
      );
      const incomingPlayerKeys = new Set<string>();
      for (const award of calculatedPlayerAwards) {
        const key = `${award.award}|${award.playerId}`;
        incomingPlayerKeys.add(key);
        const existing = existingPlayerByKey.get(key);
        if (!existing) {
          inserted += 1;
          if (run.apply) {
            await ctx.db.insert(
              "playerAwards" as never,
              {
                ...award,
                createdAt: now,
                updatedAt: now,
              } as never,
            );
          }
          continue;
        }
        const changed =
          JSON.stringify(existing.nomineeIds ?? []) !==
          JSON.stringify(award.nomineeIds);
        if (!changed) {
          unchanged += 1;
          continue;
        }
        updated += 1;
        if (run.apply) {
          await ctx.db.patch(
            existing._id as never,
            { nomineeIds: award.nomineeIds, updatedAt: now } as never,
          );
        }
      }
      const deletedPlayerRows = existingManagedPlayerAwards.filter(
        (award) =>
          !incomingPlayerKeys.has(
            `${String(award.award)}|${String(award.playerId)}`,
          ),
      );
      if (run.apply) {
        for (const award of deletedPlayerRows) {
          await ctx.db.delete(award._id as never);
        }
      }

      const deleted = deletedTeamRows.length + deletedPlayerRows.length;
      totals.processed += teamSeasonRows.length + playerTotalRows.length;
      totals.inserted += inserted;
      totals.updated += updated;
      totals.deleted += deleted;
      totals.unchanged += unchanged;
      summaries.push({
        seasonId,
        legacyId: season.legacyId,
        teamAwardsComputed: calculatedTeamAwards.length,
        playerAwardsComputed: calculatedPlayerAwards.length,
        inserted,
        updated,
        deleted,
        unchanged,
      });
    }
    if (run.apply && teamAwardsChanged) {
      await ctx.scheduler.runAfter(
        0,
        actionRef("frontend:publishOwnerRankings"),
        {},
      );
    }
    await ctx.db.patch(args.runId, {
      progress: totals,
      heartbeatAt: Date.now(),
    });
    return {
      cancelled: false,
      apply: run.apply,
      counts: totals,
      seasons: summaries,
    };
  },
});

export const createExternalTask = internalMutation({
  args: { runId: v.id("jobRuns"), kind: v.string(), payload: v.any() },
  handler: (ctx, args) => waitForExternalJob(ctx, args),
});

export const getExternalResult = internalMutationGeneric({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const task = await ctx.db
      .query("externalTasks")
      .withIndex("by_runId", (q) => q.eq("runId", args.runId))
      .first();
    if (!task) return null;
    if (task.status === "failed")
      throw new Error(task.error ?? "External task failed");
    return task.status === "completed" ? task : null;
  },
});

export const saveArtifact = internalMutationGeneric({
  args: {
    runId: v.id("jobRuns"),
    storageId: v.id("_storage"),
    kind: v.string(),
    name: v.string(),
    contentType: v.optional(v.string()),
  },
  handler: async (ctx, args) =>
    await ctx.db.insert("jobArtifacts", { ...args, createdAt: Date.now() }),
});

export const advancePipeline = internalMutation({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const parent = await ctx.db.get(args.runId);
    if (!parent) throw new Error("Pipeline not found");
    if (!isActiveJob(parent.status) || parent.status === "cancelling")
      return { state: "cancelled" as const };
    const children = await ctx.db
      .query("jobRuns")
      .withIndex("by_parentRunId", (q) => q.eq("parentRunId", args.runId))
      .collect();
    const failed = children.find(
      (child) => child.status === "failed" || child.status === "cancelled",
    );
    if (failed)
      return {
        state: "failed" as const,
        childId: failed._id,
        error: failed.error,
      };
    const active = children.find((child) => isActiveJob(child.status));
    if (active) return { state: "waiting" as const, childId: active._id };
    const stage = children.length;
    if (stage >= ACTIVE_REFRESH_STAGES.length)
      return {
        state: "complete" as const,
        children: children.map((child) => child._id),
      };
    const jobName = ACTIVE_REFRESH_STAGES[stage]!;
    const jobArgs = asRecord(parent.args);
    const child = await queueJob(ctx, {
      jobName,
      args: jobArgs,
      apply: parent.apply,
      mode: "pipeline",
      parentRunId: args.runId,
      pipelineStage: stage,
      requestedBy: parent.requestedBy,
    });
    if (!child) {
      // Retry admission without creating a competing child.
      await scheduleAfter(ctx, 60_000, runner, { runId: args.runId });
      return { state: "waiting" as const };
    }
    return { state: "started" as const, childId: child._id };
  },
});

async function fetchWithRetry(url: string, init: RequestInit, attempts = 3) {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (response.ok) return response;
      if (response.status < 500 && response.status !== 429)
        throw new Error(`HTTP ${response.status}`);
      last = new Error(`HTTP ${response.status}`);
    } catch (error) {
      last = error;
    }
    if (attempt + 1 < attempts)
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }
  throw last;
}

export const run = internalActionGeneric({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, args) => {
    const run = (await ctx.runMutation(
      mutationRef("jobRunner:prepare"),
      args,
    )) as Record<string, unknown> | null;
    if (!run) return;
    try {
      const jobName = canonicalJobName(String(run.jobName));
      if (jobName === "puckpedia-player-bio-sync") {
        const task = (await ctx.runMutation(
          mutationRef("jobRunner:getExternalResult"),
          args,
        )) as { resultChunks?: Array<{ storageId?: string }> } | null;
        if (task) {
          const storageId = task.resultChunks?.[0]?.storageId;
          if (!storageId)
            throw new Error(
              "PuckPedia worker returned no structured snapshot; update the browser worker",
            );
          await ctx.runAction(actionRef("puckpedia:process"), {
            ...args,
            storageId,
          });
        } else {
          await ctx.runMutation(mutationRef("jobRunner:createExternalTask"), {
            ...args,
            kind: jobName,
            payload: {},
          });
        }
        return;
      }
      if (jobName === "active-season-refresh") {
        const state = (await ctx.runMutation(
          mutationRef("jobRunner:advancePipeline"),
          args,
        )) as { state: string; error?: string; children?: string[] };
        if (state.state === "complete")
          await ctx.runMutation(mutationRef("jobRunner:finish"), {
            ...args,
            status: "succeeded",
            result: { childRuns: state.children },
          });
        else if (state.state === "failed" || state.state === "cancelled")
          await ctx.runMutation(mutationRef("jobRunner:finish"), {
            ...args,
            status: state.state === "failed" ? "failed" : "cancelled",
            error: state.error,
          });
        return;
      }

      if (isExternalJob(jobName)) {
        const existing = (await ctx.runMutation(
          mutationRef("jobRunner:getExternalResult"),
          args,
        )) as Record<string, unknown> | null;
        if (existing) {
          const chunks = Array.isArray(existing.resultChunks)
            ? existing.resultChunks
            : [];
          await ctx.runMutation(mutationRef("jobRunner:finish"), {
            ...args,
            status: "succeeded",
            result: { source: "browser-worker", chunks: chunks.length },
          });
          return;
        }
        const jobArgs = asRecord(run.args);
        const url = typeof jobArgs.url === "string" ? jobArgs.url : undefined;
        if (url) {
          try {
            const response = await fetchWithRetry(url, {
              headers: {
                accept: "application/json,text/html",
                "user-agent": "GSHL-Convex-Jobs/1.0",
              },
            });
            const contentType =
              response.headers.get("content-type") ??
              "application/octet-stream";
            const blob = await response.blob();
            const storageId = await ctx.storage.store(blob);
            await ctx.runMutation(mutationRef("jobRunner:saveArtifact"), {
              ...args,
              storageId,
              kind: "source-snapshot",
              name: `${jobName}-${Date.now()}`,
              contentType,
            });
            await ctx.runMutation(mutationRef("jobRunner:finish"), {
              ...args,
              status: "succeeded",
              result: { source: "direct-http", bytes: blob.size, storageId },
            });
            return;
          } catch (error) {
            await ctx.runMutation(mutationRef("jobRunner:appendEvent"), {
              ...args,
              level: "warning",
              message: `Direct HTTP failed: ${errorMessage(error)}`,
            });
          }
        }
        await ctx.runMutation(mutationRef("jobRunner:createExternalTask"), {
          ...args,
          kind: jobName,
          payload: asRecord(run.args),
        });
        return;
      }

      if (jobName === "active-roster-refresh") {
        const result = (await ctx.runMutation(
          mutationRef("jobRunner:processActiveRoster"),
          args,
        )) as { cancelled: boolean };
        await ctx.runMutation(mutationRef("jobRunner:finish"), {
          ...args,
          status: result.cancelled ? "cancelled" : "succeeded",
          result,
        });
        return;
      }

      if (jobName === "awards-backfill") {
        const result = (await ctx.runMutation(
          mutationRef("jobRunner:processAwardsBackfill"),
          args,
        )) as {
          cancelled: boolean;
          apply?: boolean;
          counts?: Progress;
          seasons?: Array<Record<string, unknown>>;
        };
        await ctx.runMutation(mutationRef("jobRunner:finish"), {
          ...args,
          status: result.cancelled ? "cancelled" : "succeeded",
          result: result.cancelled
            ? undefined
            : {
                apply: result.apply,
                counts: result.counts,
                seasons: result.seasons,
              },
        });
        return;
      }

      if (jobName === "weekly-edition-generation") {
        const result = (await ctx.runMutation(
          mutationRef("weeklyEditions:processGenerationJob"),
          args,
        )) as {
          cancelled: boolean;
          apply?: boolean;
          counts?: Progress;
        };
        await ctx.runMutation(mutationRef("jobRunner:finish"), {
          ...args,
          status: result.cancelled ? "cancelled" : "succeeded",
          result: result.cancelled
            ? undefined
            : { apply: result.apply, counts: result.counts },
        });
        return;
      }

      const batch = (await ctx.runMutation(
        mutationRef("jobRunner:processNativeBatch"),
        args,
      )) as { done: boolean; cancelled: boolean; progress?: Progress };
      if (batch.cancelled)
        await ctx.runMutation(mutationRef("jobRunner:finish"), {
          ...args,
          status: "cancelled",
        });
      else if (batch.done)
        await ctx.runMutation(mutationRef("jobRunner:finish"), {
          ...args,
          status: "succeeded",
          result: { apply: run.apply === true, counts: batch.progress },
        });
      else await scheduleAfter(ctx, 0, runner, args);
    } catch (error) {
      await ctx.runMutation(mutationRef("jobRunner:finish"), {
        ...args,
        status: "failed",
        error: errorMessage(error),
      });
    }
  },
});

export const tickSchedules = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db
      .query("jobSchedules")
      .withIndex("by_enabled_nextRunAt", (q) => q.eq("enabled", true))
      .filter((q) => q.lte(q.field("nextRunAt"), now))
      .take(20);
    for (const schedule of due) {
      const jobName = canonicalJobName(schedule.jobName);
      const jobArgs = asRecord(schedule.args);
      const run = await queueJob(ctx, {
        jobName,
        args: jobArgs,
        apply: schedule.apply,
        mode: "scheduled",
        requestedBy: "schedule:" + schedule.name,
      });
      await ctx.db.patch(schedule._id, {
        ...(run ? { lastRunAt: now, lastRunId: run._id } : {}),
        nextRunAt: now + schedule.intervalMinutes * 60_000,
        updatedAt: now,
      });
    }
  },
});
