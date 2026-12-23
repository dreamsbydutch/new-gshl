import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireMarketOwner } from "./lib/auth";

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function projectWaiverPlayer(player: Doc<"players">) {
  return {
    playerId: String(player._id),
    nhlApiId: player.nhlApiId ?? null,
    fullName: player.fullName,
    posGroup: player.posGroup,
    nhlPos: player.nhlPos ?? [],
    nhlTeam: player.nhlTeam ?? [],
    overallRating: toNullableNumber(player.overallRating),
    overallRank: toNullableNumber(player.overallRk),
    seasonRating: toNullableNumber(player.seasonRating),
    seasonRank: toNullableNumber(player.seasonRk),
  };
}

export const pool = query({
  args: { seasonId: v.id("seasons") },
  handler: async (ctx, args) => {
    const { ownerId: viewerOwnerId, franchise } = await requireMarketOwner(ctx);
    const team = await ctx.db
      .query("teams")
      .withIndex("by_seasonId_franchiseId", (q) =>
        q.eq("seasonId", args.seasonId).eq("franchiseId", franchise._id),
      )
      .first();
    const activePlayers = await ctx.db
      .query("players")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .collect();

    const players = activePlayers
      .filter((player) => !player.ownerId && !player.gshlTeamId)
      .map(projectWaiverPlayer)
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
      canAdd: Boolean(team),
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
    const { ownerId, franchise: activeFranchise } =
      await requireMarketOwner(ctx);
    const team = await ctx.db
      .query("teams")
      .withIndex("by_seasonId_franchiseId", (q) =>
        q.eq("seasonId", args.seasonId).eq("franchiseId", activeFranchise._id),
      )
      .first();
    if (!team) {
      throw new Error("No team found for the selected season.");
    }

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
