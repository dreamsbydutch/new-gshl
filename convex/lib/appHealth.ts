import { v } from "convex/values";

const nullableNumber = v.union(v.number(), v.null());

export const healthIssue = v.object({
  key: v.string(),
  area: v.union(
    v.literal("stats"),
    v.literal("rosters"),
    v.literal("totals"),
    v.literal("standings"),
    v.literal("publishing"),
    v.literal("worker"),
    v.literal("functions"),
    v.literal("website"),
  ),
  severity: v.union(v.literal("critical"), v.literal("warning")),
  title: v.string(),
  detail: v.string(),
});

export const healthDay = v.object({
  date: v.string(),
  checkedAt: v.number(),
  closed: v.boolean(),
  games: v.number(),
  finals: v.number(),
  live: v.number(),
  players: v.number(),
  checked: v.number(),
  differing: v.number(),
  differences: v.array(
    v.object({
      playerId: v.string(),
      name: v.string(),
      teamId: v.string(),
      game: v.string(),
      stat: v.string(),
      stored: nullableNumber,
      official: nullableNumber,
    }),
  ),
  missingLines: v.number(),
  unlinked: v.array(v.string()),
  inPlay: v.object({
    players: v.number(),
    stored: v.number(),
    since: nullableNumber,
  }),
  totals: v.array(
    v.object({
      teamId: v.string(),
      stat: v.string(),
      stored: nullableNumber,
      expected: v.number(),
    }),
  ),
});

export const healthReport = v.object({
  season: v.union(v.string(), v.null()),
  seasonId: v.union(v.string(), v.null()),
  rosters: v.object({
    dates: v.array(v.string()),
    capacity: nullableNumber,
    teams: v.array(
      v.object({
        id: v.string(),
        name: v.string(),
        counts: v.array(nullableNumber),
      }),
    ),
  }),
  standings: v.union(
    v.object({
      checkedAt: v.number(),
      differences: v.array(
        v.object({
          teamId: v.string(),
          stored: v.string(),
          expected: v.string(),
        }),
      ),
    }),
    v.null(),
  ),
  unscored: v.array(v.string()),
  sources: v.array(
    v.object({
      key: v.string(),
      label: v.string(),
      at: nullableNumber,
      maxAgeHours: v.number(),
    }),
  ),
  nhlMs: nullableNumber,
});

const usageRow = v.object({
  fn: v.string(),
  source: v.union(
    v.literal("browser"),
    v.literal("server"),
    v.literal("cron"),
    v.literal("scheduled"),
    v.literal("action"),
    v.literal("cli"),
  ),
  calls: v.number(),
  errors: v.number(),
  cached: v.number(),
  ioBytes: v.number(),
  egressBytes: v.number(),
  ms: v.number(),
  maxMs: v.number(),
  latency: v.array(v.number()),
  heavy: v.number(),
  conflicts: v.number(),
  lastAt: v.number(),
  lastErrorAt: v.optional(v.number()),
  lastError: v.optional(v.string()),
});
export const usageWindow = v.object({
  start: v.number(),
  missedMs: v.number(),
  rows: v.array(usageRow),
});
export const cronRun = v.object({
  fn: v.string(),
  lastAt: v.number(),
  lastOkAt: v.optional(v.number()),
  lastMs: v.number(),
  error: v.optional(v.string()),
});
export const billedUsage = v.object({
  complete: v.boolean(),
  metrics: v.array(
    v.object({
      key: v.string(),
      unit: v.string(),
      day: v.number(),
      month: v.number(),
    }),
  ),
});

export const collectorFields = {
  configured: v.boolean(),
  at: v.number(),
  okAt: v.optional(v.number()),
  error: v.optional(v.string()),
  /** Convex log position in epoch milliseconds. */
  cursor: v.number(),
  crons: v.array(cronRun),
  billed: v.optional(billedUsage),
  billedAt: v.optional(v.number()),
};
export const workerStatus = v.union(
  v.literal("running"),
  v.literal("success"),
  v.literal("failed"),
);
export const workerFields = {
  status: workerStatus,
  startedAt: v.number(),
  at: v.number(),
  okAt: v.optional(v.number()),
  liveGames: v.boolean(),
  error: v.optional(v.string()),
};
export const checkFields = {
  at: nullableNumber,
  runningSince: nullableNumber,
  error: v.union(v.string(), v.null()),
  report: v.union(healthReport, v.null()),
};
