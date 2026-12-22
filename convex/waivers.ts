import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireActiveUser, requireOwnerAccess } from "./lib/auth";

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
    const user = await requireActiveUser(ctx);
    const viewerOwnerId = user.ownerId ?? null;

    let viewerTeamId: string | null = null;
    let viewerTeamName: string | null = null;

    if (viewerOwnerId) {
      const franchises = await ctx.db
        .query("franchises")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", viewerOwnerId))
        .take(10);
      const activeFranchise =
        franchises.find((franchise) => franchise.isActive) ??
        franchises[0] ??
        null;
      if (activeFranchise) {
        viewerTeamName = activeFranchise.name;
        const team = await ctx.db
          .query("teams")
          .withIndex("by_seasonId_franchiseId", (q) =>
            q
              .eq("seasonId", args.seasonId)
              .eq("franchiseId", activeFranchise._id),
          )
          .first();
        if (team) viewerTeamId = String(team._id);
      }
    }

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
      viewerOwnerId: viewerOwnerId ? String(viewerOwnerId) : null,
      viewerTeamId,
      viewerTeamName,
      canAdd:
        (user.role === "owner" || user.role === "commissioner") &&
        Boolean(viewerOwnerId && viewerTeamId),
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
    const user = await requireActiveUser(ctx);
    const ownerId = user.ownerId;
    if (!ownerId) {
      throw new Error("Link an owner profile before adding waiver players.");
    }
    await requireOwnerAccess(ctx, ownerId);

    const franchises = await ctx.db
      .query("franchises")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
      .take(10);
    const activeFranchise =
      franchises.find((franchise) => franchise.isActive) ??
      franchises[0] ??
      null;
    if (!activeFranchise) {
      throw new Error("No active franchise found for your account.");
    }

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
