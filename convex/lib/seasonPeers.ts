import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { RosterGrade } from "../../src/lib/utils/features/roster-grades";
import { selectSeasonScope } from "../../src/lib/utils/domain/season-scope";
import { publishSeasonRatings, readSeasonRatings } from "./nhlSeasonRatings";
import { rosterGrades } from "../../src/lib/utils/features/roster-grades";
import { indexPeerFields } from "../../src/lib/utils/features/nhl-peer-index";

export async function calculateGrades(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  published?: Doc<"nhlSeasonRatings">["rows"],
): Promise<RosterGrade[]> {
  const seasons = selectSeasonScope(await ctx.db.query("seasons").collect());
  const season = seasons.find((s) => s._id === seasonId);
  if (!season) return [];
  const prior = seasons.find((s) => Number(s.year) === Number(season.year) - 1);
  const [current, previous] = await Promise.all([
    published ?? readSeasonRatings(ctx.db, seasonId),
    prior ? readSeasonRatings(ctx.db, prior._id) : [],
  ]);
  return rosterGrades(current, previous);
}

export async function publishSeasonPeers(
  ctx: MutationCtx,
  { seasonId, preview }: { seasonId: Id<"seasons">; preview: boolean },
) {
  const rows = await ctx.db
    .query("playerNhlStatLines")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .take(3001);
  if (rows.length === 3001) throw Error("Season exceeds comparison capacity");
  const published = preview
    ? undefined
    : await publishSeasonRatings(ctx.db, seasonId, rows);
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
  return { rows: rows.length, changes, published };
}
