import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { getTorontoDate } from "../../src/lib/utils/domain/contracts";
import { utcTimestampToDateKey } from "./timestamps";

export async function waiverTeam(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  franchiseId: Id<"franchises">,
) {
  const season = await ctx.db.get(seasonId);
  if (!season?.isActive || season.nhlOnly) return null;
  const today = getTorontoDate();
  const start = utcTimestampToDateKey(season.startDate);
  const end = utcTimestampToDateKey(season.endDate);
  if (!start || !end || today < start || today > end) return null;
  return ctx.db
    .query("teams")
    .withIndex("by_seasonId_franchiseId", (q) =>
      q.eq("seasonId", seasonId).eq("franchiseId", franchiseId),
    )
    .unique();
}
