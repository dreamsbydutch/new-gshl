import { v } from "convex/values";

/** One comparison of the hosted refresh with the stats already stored. */
export const liveStatCheck = v.object({
  at: v.number(),
  ms: v.number(),
  date: v.string(),
  live: v.boolean(),
  memoryMb: v.number(),
  nhlRows: v.optional(v.number()),
  /** Writes the hosted refresh would have made. Empty means both agree. */
  changes: v.optional(
    v.array(v.object({ write: v.string(), rows: v.number() })),
  ),
  error: v.optional(v.string()),
});

export const liveStatStateFields = {
  seasonId: v.id("seasons"),
  enabled: v.boolean(),
  /** Set while a check runs, so two never overlap. */
  startedAt: v.optional(v.number()),
  nextAt: v.optional(v.number()),
  matchedThrough: v.optional(v.string()),
};
