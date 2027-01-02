import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { utcTimestampToDateKey } from "./timestamps";
import {
  matchupPreviewExpiresAt,
  matchupPreviewStartsAt,
} from "../../src/lib/utils/features/matchup-preview-articles";
import { scheduleAfter } from "./scheduling";
import { internal } from "../_generated/api";

export async function windowFor(
  ctx: QueryCtx | MutationCtx,
  matchupId: Id<"matchups">,
) {
  const matchup = await ctx.db.get(matchupId);
  if (!matchup) return null;
  const week = await ctx.db.get(matchup.weekId);
  const date = utcTimestampToDateKey(week?.startDate);
  const startsAt = matchupPreviewStartsAt(date);
  const expiresAt = matchupPreviewExpiresAt(date);
  return startsAt === null || expiresAt === null
    ? null
    : { matchup, startsAt, expiresAt };
}

export async function removeIfExpired(
  ctx: MutationCtx,
  id: Id<"matchupPreviews">,
) {
  const row = await ctx.db.get(id);
  if (!row) return;
  const window = await windowFor(ctx, row.matchupId);
  if (
    !window ||
    window.expiresAt <= Date.now() ||
    ![window.matchup.homeTeamId, window.matchup.awayTeamId].includes(row.teamId)
  ) {
    await ctx.db.delete(id);
    return;
  }
  // Also upgrades legacy rows when their old start-time expiry job runs.
  await ctx.db.patch(id, {
    startsAt: window.startsAt,
    expiresAt: window.expiresAt,
  });
  await scheduleAfter(
    ctx,
    window.expiresAt - Date.now(),
    internal.matchupPreviews.expire,
    { id },
  );
}
