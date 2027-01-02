import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { publishSeasonRatings } from "./nhlSeasonRatings";
import { indexPeerFields } from "../../src/lib/utils/features/nhl-peer-index";

export async function publishSeasonPeers(
  ctx: MutationCtx,
  { seasonId, preview }: { seasonId: Id<"seasons">; preview: boolean },
) {
  const rows = await ctx.db
    .query("playerNhlStatLines")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .take(3001);
  if (rows.length === 3001) throw Error("Season exceeds comparison capacity");
  if (!preview) await publishSeasonRatings(ctx.db, seasonId, rows);
  let changes = 0;
  for (const position of ["F", "D", "G"]) {
    const fields = indexPeerFields(rows, position);
    const existing = await ctx.db
      .query("nhlPeerRanks")
      .withIndex("by_season_position", (q) =>
        q.eq("seasonId", seasonId).eq("position", position),
      )
      .unique();
    if (!existing && !fields[0]?.values.length) continue;
    if (
      existing &&
      existing.fields.every(
        (entry, i) =>
          entry.field === fields[i]?.field &&
          entry.values.join() === fields[i]?.values.join(),
      ) &&
      fields.length === existing.fields.length
    )
      continue;
    changes++;
    if (!preview) {
      if (existing) await ctx.db.patch(existing._id, { fields });
      else await ctx.db.insert("nhlPeerRanks", { seasonId, position, fields });
    }
  }
  return { rows: rows.length, changes };
}
