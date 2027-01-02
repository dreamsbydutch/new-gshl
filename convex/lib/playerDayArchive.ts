/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */

export async function archiveForSeason(ctx: any, seasonId: string) {
  return ctx.db
    .query("seasonDataArchives")
    .withIndex("by_seasonId", (q: any) => q.eq("seasonId", seasonId))
    .first();
}

export async function requireCompletedSeason(ctx: any, seasonId: string) {
  const season = await ctx.db.get(seasonId);
  if (!season) throw new Error("Season not found");
  if (season.isActive) throw new Error("Active seasons cannot be archived");
  const endDate =
    typeof season.endDate === "number"
      ? season.endDate
      : Date.parse(String(season.endDate ?? ""));
  if (!Number.isFinite(endDate) || endDate >= Date.now()) {
    throw new Error("Only completed seasons can be archived");
  }
  return season;
}
