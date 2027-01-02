import { readMarketRows } from "./marketPlayer";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { rebuildTeamLineup } from "./teamLineup";
import type { TradeRequest } from "./types/tradeTransaction";
import type { PreparedTrade } from "./types/tradeExecution";
import { queueOddsRefresh } from "./ufaBidOdds";
import { queueFreeAgentRefresh, syncPlayers } from "./storedLists";

/**
 * Atomically executes a validated trade plan: records the permanent `trades`
 * entry, transfers contracts, draft picks, and players, clears traded items
 * from `tradeBlockEntries`, and rebuilds both teams' lineups.
 *
 * Shared by commissioner `trades.record` and owner `tradeProposals.accept`.
 */
export async function executePreparedTrade(
  ctx: MutationCtx,
  {
    acceptedProposalId,
    request,
    requestId,
    fingerprint,
    plan,
    actorUserId,
    now,
  }: {
    acceptedProposalId?: Id<"tradeProposals">;
    request: TradeRequest;
    requestId: string;
    fingerprint: string;
    plan: PreparedTrade;
    actorUserId: Id<"authUsers">;
    now: number;
  },
): Promise<Id<"trades">> {
  const { franchiseA, franchiseB } = plan.source;
  const contractTransfers = plan.transferredPlayers.flatMap((move) =>
    move.contracts.map((contract) => ({
      contractId: contract._id,
      fromOwnerId: contract.ownerId,
      toOwnerId: plan.contractOwners.get(contract._id)!,
      before: JSON.stringify(contract),
    })),
  );
  const originalPicks = new Map(plan.source.picks.map((p) => [p._id, p]));
  const id = await ctx.db.insert("trades", {
    seasonId: request.seasonId,
    effectiveDate: request.effectiveDate,
    requestId,
    fingerprint,
    teamAId: request.teamAId,
    teamBId: request.teamBId,
    teamAName: franchiseA.name,
    teamBName: franchiseB.name,
    teamALogoUrl: franchiseA.logoUrl ?? null,
    teamBLogoUrl: franchiseB.logoUrl ?? null,
    players: plan.preview.players.map(
      ({ contracts: _contracts, ...player }) => player,
    ),
    picks: plan.preview.picks,
    contractTransfers,
    pickChanges: plan.pickChanges.map((pick) => ({
      pickId: pick._id,
      before: JSON.stringify(originalPicks.get(pick._id)),
      after: JSON.stringify(pick),
    })),
    notes: request.notes.trim(),
    createdBy: actorUserId,
    createdAt: now,
  });

  for (const transfer of contractTransfers) {
    await ctx.db.patch(transfer.contractId, {
      ownerId: transfer.toOwnerId,
      updatedAt: now,
    });
  }

  for (const pick of plan.pickChanges) {
    const previous = originalPicks.get(pick._id);
    if (
      previous?.gshlTeamId !== pick.gshlTeamId ||
      pick.playerId ||
      pick.isSigning
    ) {
      const listings = await ctx.db
        .query("tradeBlockEntries")
        .withIndex("by_pickId", (q) => q.eq("pickId", pick._id))
        .take(11);
      for (const listing of listings) await ctx.db.delete(listing._id);
    }
    await ctx.db.patch(pick._id, {
      gshlTeamId: pick.gshlTeamId,
      originalTeamId: pick.originalTeamId,
      isTraded: pick.isTraded,
      playerId: pick.playerId,
      isSigning: pick.isSigning,
      updatedAt: now,
    });
  }

  for (const move of plan.transferredPlayers) {
    const ownerId =
      move.to._id === request.teamAId ? franchiseA.ownerId : franchiseB.ownerId;
    if (
      move.player.ownerId !== ownerId ||
      move.player.gshlTeamId !== move.to._id
    ) {
      await ctx.db.patch(move.player._id, {
        ownerId,
        gshlTeamId: move.to._id,
        lineupPos: null,
        updatedAt: now,
      });
    }
    const listings = await ctx.db
      .query("tradeBlockEntries")
      .withIndex("by_playerId", (q) => q.eq("playerId", move.player._id))
      .take(11);
    if (listings.length > 10)
      throw Error("Too many trade-block listings for the player");
    for (const listing of listings) await ctx.db.delete(listing._id);
  }

  if (plan.transferredPlayers.length) {
    for (const [ownerId, teamId] of [
      [franchiseA.ownerId, request.teamAId],
      [franchiseB.ownerId, request.teamBId],
    ] as const) {
      await rebuildTeamLineup(ctx, {
        policy: "signing",
        ownerId,
        teamId,
        updatedAt: now,
      });
    }
  }

  // Commissioner trades and owner trades invalidate the same outstanding offers,
  // including any picks newly reserved for incoming keepers.
  const moved = new Set([
    ...request.playerIdsA,
    ...request.playerIdsB,
    ...request.pickIdsA,
    ...request.pickIdsB,
    ...plan.pickChanges
      .filter((pick) => pick.isSigning)
      .map((pick) => pick._id),
  ]);
  const pending = await readMarketRows(
    ctx.db
      .query("tradeProposals")
      .withIndex("by_seasonId_status_expiresAt", (q) =>
        q
          .eq("seasonId", request.seasonId)
          .eq("status", "pending")
          .gte("expiresAt", now + 1),
      ),
    "Pending trade offers",
  );
  for (const offer of pending) {
    if (offer._id === acceptedProposalId) continue;
    const assets = [
      ...offer.proposerPlayerIds,
      ...offer.recipientPlayerIds,
      ...offer.proposerPickIds,
      ...offer.recipientPickIds,
    ];
    if (assets.some((asset) => moved.has(asset))) {
      await ctx.db.patch(offer._id, {
        status: "expired",
        responseNote: "Expired because an included asset was traded.",
        updatedAt: now,
      });
    }
  }
  await syncPlayers(
    ctx,
    plan.transferredPlayers.map(({ player }) => player._id),
  );
  await queueFreeAgentRefresh(ctx);
  await queueOddsRefresh(ctx);
  return id;
}
