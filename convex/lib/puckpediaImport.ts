import type { Counts } from "./types/puckpediaImport";
import type { MutationCtx } from "../_generated/server";
import type { DirectoryPlayer } from "../../scripts/src/domains/maintenance/player-directory";
import { toUtcTimestamp } from "./timestamps";

export const emptyCounts = (): Counts => ({
  processed: 0,
  updated: 0,
  inserted: 0,
  contractsInserted: 0,
  contractsUpdated: 0,
  seasonsInserted: 0,
  skipped: 0,
});

export async function candidates(ctx: MutationCtx, source: DirectoryPlayer) {
  const byId = await ctx.db
    .query("players")
    .withIndex("by_nhlApiId", (q) => q.eq("nhlApiId", source.nhlApiId))
    .take(3);
  if (byId.length) return byId;
  const byName = await ctx.db
    .query("players")
    .withIndex("by_fullName", (q) => q.eq("fullName", source.fullName))
    .take(10);
  const birthday = toUtcTimestamp(source.birthDate);
  if (birthday === null) return byName;
  const byBirth = await ctx.db
    .query("players")
    .withIndex("by_birthday", (q) => q.eq("birthday", birthday))
    .take(100);
  const legacyBirth = await ctx.db
    .query("players")
    .withIndex("by_birthday", (q) => q.eq("birthday", source.birthDate))
    .take(100);
  return [
    ...new Map(
      [...byName, ...byBirth, ...legacyBirth].map((p) => [p._id, p]),
    ).values(),
  ];
}
