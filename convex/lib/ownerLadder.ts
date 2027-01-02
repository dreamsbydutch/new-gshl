import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { queueOddsRefresh } from "./ufaBidOdds";

export function rankingSnapshot(ctx: QueryCtx, key: string) {
  return ctx.db
    .query("rankingSnapshots")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

export async function publishRanking(
  ctx: MutationCtx,
  key: string,
  payload: Doc<"rankingSnapshots">["payload"],
) {
  const existing = await rankingSnapshot(ctx, key);
  // Roster timestamps describe the last grade change. Owner timestamps also fence older jobs.
  if (
    existing &&
    Array.isArray(payload) &&
    JSON.stringify(existing.payload) === JSON.stringify(payload)
  )
    return;
  const publishedAt = Date.now();
  if (existing) await ctx.db.patch(existing._id, { payload, publishedAt });
  else await ctx.db.insert("rankingSnapshots", { key, payload, publishedAt });
  if (key === "owners") await queueOddsRefresh(ctx);
}
