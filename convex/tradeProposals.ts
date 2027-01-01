import { requireInAppTransactions } from "../src/lib/config/market";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { toNullableNumber } from "../src/lib/utils/core/data";
import {
  activeOwnerFranchise,
  activeMarketOwner,
  requireMarketOwner,
} from "./lib/auth";
import { executePreparedTrade } from "./lib/tradeExecution";
import { prepareTrade, tradeFingerprint } from "./lib/tradeTransaction";
import type { TradeRequest } from "./lib/types/tradeTransaction";
import {
  getTorontoDate,
  transferableContractKind,
} from "../src/lib/utils/domain/contracts";
import { utcTimestampToDateKey } from "./lib/timestamps";
import {
  PENDING_LIMIT,
  PROPOSAL_TTL_MS,
  emitTradeNotification,
  packageKey,
  pendingProposal,
  projectProposal,
  proposalReader,
  requireBothSides,
  resolveActiveSeasonAndTeams,
  summarizePackage,
} from "./lib/tradeProposalReads";
import { activeFantasySeason } from "../src/lib/utils/domain/season-scope";
const MAX_NOTE_LENGTH = 500;

export const incomingCount = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await activeMarketOwner(ctx);
    if (!viewer) return 0;
    const now = Date.now();
    const pending = await proposalReader(
      ctx,
      viewer.ownerId,
      now,
    )(true, "pending");
    return pending.filter((p) => p.expiresAt > now).length;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const viewerOwnerId = (await activeMarketOwner(ctx))?.ownerId;
    if (!viewerOwnerId) {
      return { incoming: [], outgoing: [], recent: [] };
    }
    const now = Date.now();
    const proposals = proposalReader(ctx, viewerOwnerId, now);
    const [incomingPending, outgoingPending, ...resolved] = await Promise.all([
      proposals(true, "pending"),
      proposals(false, "pending"),
      proposals(true, "accepted"),
      proposals(false, "accepted"),
      proposals(true, "declined"),
      proposals(false, "declined"),
    ]);

    const activeIncoming = incomingPending
      .filter((p) => p.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    const activeOutgoing = outgoingPending
      .filter((p) => p.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    const activeRecent = resolved
      .flat()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 12);

    const allDocs = [...activeIncoming, ...activeOutgoing, ...activeRecent];
    if (!allDocs.length) return { incoming: [], outgoing: [], recent: [] };
    const uniquePlayerIds = [
      ...new Set(
        allDocs.flatMap((doc) => [
          ...doc.proposerPlayerIds,
          ...doc.recipientPlayerIds,
        ]),
      ),
    ];
    const uniquePickIds = [
      ...new Set(
        allDocs.flatMap((doc) => [
          ...doc.proposerPickIds,
          ...doc.recipientPickIds,
        ]),
      ),
    ];
    const [seasons, playerDocs, pickDocs, playerContracts] = await Promise.all([
      ctx.db.query("seasons").take(201),
      Promise.all(uniquePlayerIds.map((id) => ctx.db.get(id))),
      Promise.all(uniquePickIds.map((id) => ctx.db.get(id))),
      Promise.all(
        uniquePlayerIds.map((id) =>
          ctx.db
            .query("contracts")
            .withIndex("by_playerId", (q) => q.eq("playerId", id))
            .order("desc")
            .take(50),
        ),
      ),
    ]);

    const activeSeason = activeFantasySeason(seasons);
    const activeYear = toNullableNumber(activeSeason?.year);
    const today = getTorontoDate(new Date(now));

    const playersById = new Map<string, Doc<"players">>();
    for (const player of playerDocs) {
      if (player) playersById.set(String(player._id), player);
    }
    const picksById = new Map<string, Doc<"draftPicks">>();
    for (const pick of pickDocs) {
      if (pick) picksById.set(String(pick._id), pick);
    }
    const contractByPlayerId = new Map<string, Doc<"contracts">>();
    for (const contract of playerContracts.flat()) {
      if (!transferableContractKind(contract)) continue;
      const expiry = utcTimestampToDateKey(
        contract.expiryDate ?? contract.capHitEndDate,
      );
      if (expiry && expiry < today) continue;
      const playerKey = String(contract.playerId);
      if (!contractByPlayerId.has(playerKey)) {
        contractByPlayerId.set(playerKey, contract);
      }
    }

    const enrichment = {
      playersById,
      picksById,
      contractByPlayerId,
      activeYear,
    };

    const incoming = activeIncoming.map((p) =>
      projectProposal(p, viewerOwnerId, now, enrichment),
    );
    const outgoing = activeOutgoing.map((p) =>
      projectProposal(p, viewerOwnerId, now, enrichment),
    );
    const recent = activeRecent.map((p) =>
      projectProposal(p, viewerOwnerId, now, enrichment),
    );

    return { incoming, outgoing, recent };
  },
});

export const propose = mutation({
  args: {
    recipientOwnerId: v.id("owners"),
    proposerPlayerIds: v.array(v.id("players")),
    recipientPlayerIds: v.array(v.id("players")),
    proposerPickIds: v.array(v.id("draftPicks")),
    recipientPickIds: v.array(v.id("draftPicks")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireInAppTransactions();
    const user = await requireMarketOwner(ctx);
    const proposerOwnerId = user.ownerId;
    if (proposerOwnerId === args.recipientOwnerId) {
      throw new Error("Choose another team as your trade partner.");
    }
    requireBothSides(args);
    const key = packageKey(args);
    const note = (args.note ?? "").trim().slice(0, MAX_NOTE_LENGTH);
    const now = Date.now();
    const effectiveDate = getTorontoDate(new Date(now));

    const [sent, received] = await Promise.all([
      proposalReader(ctx, proposerOwnerId, now)(false, "pending"),
      proposalReader(ctx, args.recipientOwnerId, now)(true, "pending"),
    ]);
    if (
      sent.some(
        (p) =>
          p.recipientOwnerId === args.recipientOwnerId && packageKey(p) === key,
      )
    )
      throw new Error("This trade offer is already pending.");
    if (sent.length >= PENDING_LIMIT || received.length >= PENDING_LIMIT)
      throw new Error(
        "Resolve pending offers before submitting another trade.",
      );
    const { season, entryA, entryB } = await resolveActiveSeasonAndTeams(
      ctx,
      user.franchise,
      args.recipientOwnerId,
    );

    const request: TradeRequest = {
      seasonId: season._id,
      teamAId: entryA.team._id,
      teamBId: entryB.team._id,
      effectiveDate,
      playerIdsA: args.proposerPlayerIds,
      playerIdsB: args.recipientPlayerIds,
      pickIdsA: args.proposerPickIds,
      pickIdsB: args.recipientPickIds,
      notes: note,
    };

    // Enforces ownership, keeper-pick rules, and salary-cap compliance for BOTH teams.
    const plan = await prepareTrade(ctx, request, {
      proposerFranchiseId: user.franchise._id,
      recipientFranchiseId: entryB.franchise._id,
    });

    const summarizeSide = (teamId: Id<"teams">) => [
      ...plan.preview.players
        .filter((p) => p.fromTeamId === teamId)
        .map((p) => p.playerName),
      ...plan.preview.picks
        .filter((p) => p.fromTeamId === teamId)
        .map((p) => p.label),
    ];
    const proposerAssetsSummary = summarizeSide(entryA.team._id);
    const recipientAssetsSummary = summarizeSide(entryB.team._id);

    const proposalId = await ctx.db.insert("tradeProposals", {
      seasonId: season._id,
      proposerOwnerId,
      recipientOwnerId: args.recipientOwnerId,
      proposerTeamId: entryA.team._id,
      recipientTeamId: entryB.team._id,
      proposerTeamName: entryA.franchise.name,
      recipientTeamName: entryB.franchise.name,
      proposerTeamLogoUrl: entryA.franchise.logoUrl ?? null,
      recipientTeamLogoUrl: entryB.franchise.logoUrl ?? null,
      proposerPlayerIds: args.proposerPlayerIds,
      recipientPlayerIds: args.recipientPlayerIds,
      proposerPickIds: args.proposerPickIds,
      recipientPickIds: args.recipientPickIds,
      proposerAssetsSummary,
      recipientAssetsSummary,
      note,
      status: "pending",
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + PROPOSAL_TTL_MS,
    });

    const summaryBody = `${entryA.franchise.name} offers ${summarizePackage(proposerAssetsSummary)} for ${summarizePackage(recipientAssetsSummary)}.${note ? ` "${note}"` : ""}`;
    await emitTradeNotification(ctx, {
      key: `trade_proposal:${String(proposalId)}`,
      category: "trade_proposal",
      ownerId: args.recipientOwnerId,
      franchiseId: entryA.franchise._id,
      title: `Trade offer from ${entryA.franchise.name}`,
      body: summaryBody,
      href: "/lockerroom?view=makeTrade",
      now,
    });

    return proposalId;
  },
});

export const accept = mutation({
  args: {
    proposalId: v.id("tradeProposals"),
  },
  handler: async (ctx, args) => {
    requireInAppTransactions();
    const { user, proposal, now } = await pendingProposal(
      ctx,
      args.proposalId,
      "accept",
    );
    const effectiveDate = getTorontoDate(new Date(now));
    const request: TradeRequest = {
      seasonId: proposal.seasonId,
      teamAId: proposal.proposerTeamId,
      teamBId: proposal.recipientTeamId,
      effectiveDate,
      playerIdsA: proposal.proposerPlayerIds,
      playerIdsB: proposal.recipientPlayerIds,
      pickIdsA: proposal.proposerPickIds,
      pickIdsB: proposal.recipientPickIds,
      notes: proposal.note,
    };

    // Re-validates ownership, keeper-pick rules, and salary-cap compliance before executing.
    requireBothSides(proposal);
    const proposer = await activeOwnerFranchise(ctx, proposal.proposerOwnerId);
    if (!proposer)
      throw new Error("Team ownership changed. Request a new offer.");
    const plan = await prepareTrade(ctx, request, {
      proposerFranchiseId: proposer._id,
      recipientFranchiseId: user.franchise._id,
    });
    const requestId = `proposal:${String(proposal._id)}`;
    const fingerprint = tradeFingerprint(request);

    const tradeId = await executePreparedTrade(ctx, {
      acceptedProposalId: proposal._id,
      request,
      requestId,
      fingerprint,
      plan,
      actorUserId: user._id,
      now,
    });

    await ctx.db.patch(proposal._id, {
      status: "accepted",
      tradeId,
      respondedBy: user._id,
      updatedAt: now,
    });

    const dealBody = `${proposal.proposerTeamName} traded ${summarizePackage(proposal.proposerAssetsSummary)} to ${proposal.recipientTeamName} for ${summarizePackage(proposal.recipientAssetsSummary)}.`;

    // Notify proposing owner immediately.
    await emitTradeNotification(ctx, {
      key: `trade_accepted:${String(proposal._id)}`,
      category: "trade_completed",
      ownerId: proposal.proposerOwnerId,
      franchiseId: plan.source.franchiseB._id,
      title: `${proposal.recipientTeamName} accepted your trade`,
      body: dealBody,
      href: "/lockerroom?view=makeTrade",
      now,
    });

    // Notify league / commissioner that the trade processed.
    await emitTradeNotification(ctx, {
      key: `trade_completed:${String(tradeId)}`,
      category: "trade_completed",
      excludeOwnerId: proposal.proposerOwnerId,
      franchiseId: plan.source.franchiseA._id,
      title: `Trade: ${proposal.proposerTeamName} & ${proposal.recipientTeamName}`,
      body: dealBody,
      href: "/lockerroom?view=makeTrade",
      now,
    });

    return { tradeId };
  },
});

export const decline = mutation({
  args: {
    proposalId: v.id("tradeProposals"),
    responseNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireInAppTransactions();
    const { user, proposal, now } = await pendingProposal(
      ctx,
      args.proposalId,
      "decline",
    );
    const responseNote = (args.responseNote ?? "")
      .trim()
      .slice(0, MAX_NOTE_LENGTH);
    await ctx.db.patch(proposal._id, {
      status: "declined",
      responseNote: responseNote || undefined,
      respondedBy: user._id,
      updatedAt: now,
    });

    const recipientTeam = await ctx.db.get(proposal.recipientTeamId);
    await emitTradeNotification(ctx, {
      key: `trade_declined:${String(proposal._id)}`,
      category: "trade_proposal",
      ownerId: proposal.proposerOwnerId,
      franchiseId: recipientTeam?.franchiseId,
      title: `${proposal.recipientTeamName} declined your trade`,
      body: responseNote
        ? `${proposal.recipientTeamName} declined: "${responseNote}"`
        : `${proposal.recipientTeamName} declined your offer (${summarizePackage(proposal.proposerAssetsSummary)} for ${summarizePackage(proposal.recipientAssetsSummary)}).`,
      href: "/lockerroom?view=makeTrade",
      now,
    });
  },
});

export const cancel = mutation({
  args: {
    proposalId: v.id("tradeProposals"),
  },
  handler: async (ctx, args) => {
    requireInAppTransactions();
    const { proposal, now } = await pendingProposal(
      ctx,
      args.proposalId,
      "cancel",
    );
    await ctx.db.patch(proposal._id, {
      status: "cancelled",
      updatedAt: now,
    });
  },
});
