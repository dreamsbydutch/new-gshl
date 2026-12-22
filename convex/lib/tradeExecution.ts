import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { rebuildTeamLineup } from "./teamLineup";
import type { prepareTrade, TradeRequest } from "./tradeTransaction";

type PreparedTrade = Awaited<ReturnType<typeof prepareTrade>>;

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
    request,
    requestId,
    fingerprint,
    plan,
    actorUserId,
    now,
  }: {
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
      before: JSON.stringify(
        plan.source.picks.find((source) => source._id === pick._id),
      ),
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
    const previous = plan.source.picks.find((p) => p._id === pick._id);
    if (
      previous?.gshlTeamId !== pick.gshlTeamId ||
      pick.playerId ||
      pick.isSigning
    ) {
      const listing = await ctx.db
        .query("tradeBlockEntries")
        .withIndex("by_pickId", (q) => q.eq("pickId", pick._id))
        .unique();
      if (listing) await ctx.db.delete(listing._id);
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
      .withIndex("by_ownerId_playerId", (q) =>
        q
          .eq(
            "ownerId",
            move.from._id === request.teamAId
              ? franchiseA.ownerId
              : franchiseB.ownerId,
          )
          .eq("playerId", move.player._id),
      )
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

  return id;
}
