import { v } from "convex/values";

/** Practice runs every stage but sends no writes. Only live changes stats. */
export const statWorkerMode = v.union(
  v.literal("off"),
  v.literal("practice"),
  v.literal("live"),
);

/** What is already done, so a restarted worker repeats nothing. */
export const statCheckpoint = v.object({
  lastNhlSyncAt: v.optional(v.number()),
  lastYahooSyncAt: v.optional(v.number()),
  lockedRosterDates: v.optional(v.array(v.string())),
  reconciledThrough: v.optional(v.string()),
  morningRecheckOn: v.optional(v.string()),
  nightlyCompletedThrough: v.optional(v.string()),
  nightlyGameDayThrough: v.optional(v.string()),
  nightlyRetry: v.optional(
    v.object({ date: v.string(), failures: v.number(), retryAt: v.number() }),
  ),
});

export const statSeason = {
  seasonId: v.id("seasons"),
  leagueId: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  nhlEndDate: v.string(),
};

export const statWorkerStateFields = {
  ...statSeason,
  mode: statWorkerMode,
  checkpoint: statCheckpoint,
  /** Set while a cycle runs, so two never overlap. */
  startedAt: v.optional(v.number()),
  nextAt: v.optional(v.number()),
  /** Failed cycles in a row. */
  failures: v.number(),
};

export const statStage = v.union(
  v.literal("weekly rollover"),
  v.literal("current rosters"),
  v.literal("NHL stats"),
  v.literal("season totals"),
  v.literal("NHL season stats"),
  v.literal("past lineups"),
  v.literal("open weeks"),
);

const statStageResult = v.object({
  stage: statStage,
  date: v.string(),
  ms: v.number(),
  memoryMb: v.number(),
  error: v.optional(v.string()),
  changes: v.optional(
    v.array(v.object({ write: v.string(), rows: v.number() })),
  ),
});

export const statWorkerRunFields = {
  at: v.number(),
  ms: v.number(),
  live: v.boolean(),
  liveGames: v.boolean(),
  stages: v.array(statStageResult),
  error: v.optional(v.string()),
};

/** Rows removed after a Yahoo lineup change, kept as a file for recovery. */
export const statWorkerBackupFields = {
  name: v.string(),
  at: v.number(),
  sha256: v.string(),
  storageId: v.id("_storage"),
};
