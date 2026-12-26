import { marketPolicy, requireInAppTransactions } from "../src/lib/config/market";
import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireMarketOwner } from "./lib/auth";

import { projectMarketPlayer, readMarketRows } from "./lib/marketPlayer";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { getTorontoDate } from "../src/lib/utils/domain/contracts";

async function waiverTeam(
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

export const pool = query({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, args) => {
    const { ownerId: viewerOwnerId, franchise } = await requireMarketOwner(ctx);
    const team = await waiverTeam(ctx, args.seasonId, franchise._id);
    // Imported free agents can have an explicit null or an absent owner.
    const activePlayers = team
      ? (
          await Promise.all(
            [null, undefined].map((ownerId) =>
              readMarketRows(
                ctx.db
                  .query("players")
                  .withIndex("by_isActive_ownerId", (q) =>
                    q.eq("isActive", true).eq("ownerId", ownerId),
                  ),
                "Waiver pool",
              ),
            ),
          )
        ).flat()
      : [];

    const players = activePlayers
      .filter((player) => !player.ownerId && !player.gshlTeamId)
      .map(projectMarketPlayer)
      .sort(
        (left, right) =>
          (right.overallRating ?? -Infinity) -
            (left.overallRating ?? -Infinity) ||
          left.fullName.localeCompare(right.fullName),
      );

    return {
      viewerOwnerId: String(viewerOwnerId),
      viewerTeamId: team ? String(team._id) : null,
      viewerTeamName: franchise.name,
      canAdd: Boolean(team) && !marketPolicy.usesYahoo(),
      players,
    };
  },
});

export const addPlayer = mutation({
  args: {
    seasonId: v.id("seasons"),
    playerId: v.id("players"),
  },
  handler: async (ctx, args) => {
    requireInAppTransactions();
    const { ownerId, franchise: activeFranchise } =
      await requireMarketOwner(ctx);
    const team = await waiverTeam(ctx, args.seasonId, activeFranchise._id);
    if (!team) throw new Error("Waivers are closed for this team and season.");

    const player = await ctx.db.get(args.playerId);
    if (!player?.isActive) {
      throw new Error("Player is not active or could not be found.");
    }
    if (player.ownerId || player.gshlTeamId) {
      throw new Error("This player is already on an active roster.");
    }

    const now = Date.now();
    await ctx.db.patch(player._id, {
      ownerId,
      gshlTeamId: team._id,
      lineupPos: "BN",
      updatedAt: now,
    });

    return {
      playerId: String(player._id),
      fullName: player.fullName,
      teamName: activeFranchise.name,
    };
  },
});
