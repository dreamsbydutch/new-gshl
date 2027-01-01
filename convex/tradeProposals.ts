import { requireInAppTransactions } from "../src/lib/config/market";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { toNullableNumber } from "../src/lib/utils/core/data";
import {
  activeOwnerFranchise,
  activeMarketOwner,
  requireMarketOwner,
} from "./lib/auth";
import { emitNotification as emitSharedNotification } from "./lib/notificationEvents";
import { executePreparedTrade } from "./lib/tradeExecution";
import {
  prepareTrade,
  tradeFingerprint,
  type TradeRequest,
} from "./lib/tradeTransaction";
import {
  getTorontoDate,
  transferableContractKind,
} from "../src/lib/utils/domain/contracts";
import { utcTimestampToDateKey } from "./lib/timestamps";

const PROPOSAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RECENT_RESOLVED_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_NOTE_LENGTH = 500;
const PENDING_LIMIT = 50;

type PackageAssets = Pick<
  Doc<"tradeProposals">,
  | "proposerPlayerIds"
  | "recipientPlayerIds"
  | "proposerPickIds"
  | "recipientPickIds"
>;
function requireBothSides(offer: PackageAssets) {
  const {
    proposerPlayerIds,
    recipientPlayerIds,
    proposerPickIds,
    recipientPickIds,
  } = offer;
  if (
    !(proposerPlayerIds.length || proposerPickIds.length) ||
    !(recipientPlayerIds.length || recipientPickIds.length)
  )
    throw new Error("Include at least one asset on both sides of the trade.");
}
function packageKey(offer: PackageAssets) {
  return JSON.stringify(
    [
      offer.proposerPlayerIds,
      offer.recipientPlayerIds,
      offer.proposerPickIds,
      offer.recipientPickIds,
    ].map((ids) => [...ids].sort()),
  );
}

async function resolveActiveSeasonAndTeams(
  ctx: QueryCtx | MutationCtx,
  franchiseA: Doc<"franchises">,
  ownerBId: Id<"owners">,
) {
  const [seasons, franchiseB] = await Promise.all([
    ctx.db.query("seasons").take(201),
    activeOwnerFranchise(ctx, ownerBId),
  ]);
  const season = seasons.find((s) => s.isActive && !s.nhlOnly);
  if (!season) throw new Error("No active GSHL season found.");
  if (!franchiseB) throw new Error("Choose an active trade partner.");
  const entry = async (franchise: Doc<"franchises">) => {
    const team = await ctx.db
      .query("teams")
      .withIndex("by_seasonId_franchiseId", (q) =>
        q.eq("seasonId", season._id).eq("franchiseId", franchise._id),
      )
      .unique();
    if (!team)
      throw new Error("Both owners must have an active team this season.");
    return { team, franchise };
  };
  const [entryA, entryB] = await Promise.all([
    entry(franchiseA),
    entry(franchiseB),
  ]);
  return { season, entryA, entryB };
}

function summarizePackage(items: readonly string[]): string {
  if (!items.length) return "no assets";
  if (items.length <= 3) return items.join(", ");
  return `${items.slice(0, 2).join(", ")} + ${items.length - 2} more`;
}

async function emitTradeNotification(
  ctx: MutationCtx,
  event: {
    key: string;
    category: "trade_proposal" | "trade_completed";
    title: string;
    body: string;
    href: string;
    ownerId?: Id<"owners">;
    excludeOwnerId?: Id<"owners">;
    franchiseId?: Id<"franchises">;
    now: number;
  },
) {
  await emitSharedNotification(ctx, {
    key: event.key,
    category: event.category,
    ownerId: event.ownerId,
    excludeOwnerId: event.excludeOwnerId,
    subject: event.franchiseId
      ? { kind: "team", franchiseId: event.franchiseId }
      : undefined,
    title: event.title.slice(0, 100),
    body: event.body.slice(0, 500),
    href: event.href,
    expiresAt: event.now + 7 * 24 * 60 * 60 * 1000,
  });
}

type EnrichedProposalAsset =
  | {
      kind: "player";
      id: string;
      fullName: string;
      posGroup: string;
      nhlPos: string[];
      defenseSides?: string[] | null;
      nhlTeam: string[];
      currentRating: number | null;
      currentRank: number | null;
      overallRating: number | null;
      overallRank: number | null;
      isUnderContract: boolean;
      capHit: number | null;
      yearsRemaining: number | null;
      expiryStatus: string | null;
    }
  | {
      kind: "pick";
      id: string;
      label: string;
      round: number;
    };

function buildEnrichedSideAssets({
  playerIds,
  pickIds,
  summaryLabels,
  playersById,
  picksById,
  contractByPlayerId,
  activeYear,
}: {
  playerIds: readonly Id<"players">[];
  pickIds: readonly Id<"draftPicks">[];
  summaryLabels: readonly string[];
  playersById: ReadonlyMap<string, Doc<"players">>;
  picksById: ReadonlyMap<string, Doc<"draftPicks">>;
  contractByPlayerId: ReadonlyMap<string, Doc<"contracts">>;
  activeYear: number | null;
}): { assets: EnrichedProposalAsset[]; salaryTotal: number } {
  const assets: EnrichedProposalAsset[] = [];
  let salaryTotal = 0;

  playerIds.forEach((playerId, index) => {
    const id = String(playerId);
    const player = playersById.get(id);
    const contract = contractByPlayerId.get(id);
    const expiry = utcTimestampToDateKey(
      contract?.expiryDate ?? contract?.capHitEndDate,
    );
    const term = Number(contract?.contractLength);
    const rawYears =
      expiry && activeYear
        ? Math.max(1, Number(expiry.slice(0, 4)) - activeYear + 1)
        : null;
    const yearsRemaining =
      rawYears != null && term > 0 ? Math.min(term, rawYears) : rawYears;
    const capHit = contract
      ? toNullableNumber(contract.capHit ?? contract.contractSalary)
      : null;
    if (capHit != null && capHit > 0) {
      salaryTotal += capHit;
    }
    assets.push({
      kind: "player",
      id,
      fullName: player?.fullName ?? summaryLabels[index] ?? "Player",
      posGroup: player?.posGroup ?? "F",
      nhlPos: player?.nhlPos ?? [],
      defenseSides: player?.defenseSides,
      nhlTeam: player?.nhlTeam ?? [],
      currentRating: toNullableNumber(player?.currentRating),
      currentRank: toNullableNumber(player?.currentRk),
      // Web versions before Overall had its own rating still read this pair.
      overallRating: toNullableNumber(player?.overallRating),
      overallRank: toNullableNumber(player?.overallRk),
      isUnderContract: Boolean(contract),
      capHit,
      yearsRemaining,
      expiryStatus: contract?.expiryStatus ?? null,
    });
  });

  pickIds.forEach((pickId, index) => {
    const id = String(pickId);
    const pick = picksById.get(id);
    const summaryLabel = summaryLabels[playerIds.length + index];
    assets.push({
      kind: "pick",
      id,
      label:
        summaryLabel ??
        (pick
          ? `Round ${pick.round}${pick.pick ? ` · Pick ${pick.pick}` : ""}`
          : "Draft pick"),
      round: Number(pick?.round ?? 0),
    });
  });

  return { assets, salaryTotal };
}

function projectProposal(
  doc: Doc<"tradeProposals">,
  viewerOwnerId: Id<"owners">,
  now: number,
  enrichment: {
    playersById: ReadonlyMap<string, Doc<"players">>;
    picksById: ReadonlyMap<string, Doc<"draftPicks">>;
    contractByPlayerId: ReadonlyMap<string, Doc<"contracts">>;
    activeYear: number | null;
  },
) {
  const isExpiredPending = doc.status === "pending" && doc.expiresAt <= now;
  const proposerSide = buildEnrichedSideAssets({
    playerIds: doc.proposerPlayerIds,
    pickIds: doc.proposerPickIds,
    summaryLabels: doc.proposerAssetsSummary,
    ...enrichment,
  });
  const recipientSide = buildEnrichedSideAssets({
    playerIds: doc.recipientPlayerIds,
    pickIds: doc.recipientPickIds,
    summaryLabels: doc.recipientAssetsSummary,
    ...enrichment,
  });

  return {
    id: String(doc._id),
    seasonId: String(doc.seasonId),
    direction:
      doc.recipientOwnerId === viewerOwnerId
        ? ("incoming" as const)
        : ("outgoing" as const),
    proposerOwnerId: String(doc.proposerOwnerId),
    recipientOwnerId: String(doc.recipientOwnerId),
    proposerTeamName: doc.proposerTeamName,
    recipientTeamName: doc.recipientTeamName,
    proposerTeamLogoUrl: doc.proposerTeamLogoUrl,
    recipientTeamLogoUrl: doc.recipientTeamLogoUrl,
    proposerPlayerIds: doc.proposerPlayerIds.map(String),
    recipientPlayerIds: doc.recipientPlayerIds.map(String),
    proposerPickIds: doc.proposerPickIds.map(String),
    recipientPickIds: doc.recipientPickIds.map(String),
    proposerAssetsSummary: doc.proposerAssetsSummary,
    recipientAssetsSummary: doc.recipientAssetsSummary,
    proposerAssets: proposerSide.assets,
    recipientAssets: recipientSide.assets,
    proposerSalaryTotal: proposerSide.salaryTotal,
    recipientSalaryTotal: recipientSide.salaryTotal,
    note: doc.note,
    responseNote: doc.responseNote ?? null,
    status: isExpiredPending ? ("expired" as const) : doc.status,
    tradeId: doc.tradeId ? String(doc.tradeId) : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    expiresAt: doc.expiresAt,
  };
}

function proposalReader(
  ctx: QueryCtx,
  viewerOwnerId: Id<"owners">,
  now: number,
) {
  const cutoff = now - RECENT_RESOLVED_MS;
  // Pending offers keep their creation timestamp until a terminal transition.
  return (incoming: boolean, status: "pending" | "accepted" | "declined") => {
    const since = status === "pending" ? now - PROPOSAL_TTL_MS + 1 : cutoff;
    const rows = ctx.db.query("tradeProposals");
    const indexed = incoming
      ? rows.withIndex("by_recipientOwnerId_status_updatedAt", (q) =>
          q
            .eq("recipientOwnerId", viewerOwnerId)
            .eq("status", status)
            .gte("updatedAt", since),
        )
      : rows.withIndex("by_proposerOwnerId_status_updatedAt", (q) =>
          q
            .eq("proposerOwnerId", viewerOwnerId)
            .eq("status", status)
            .gte("updatedAt", since),
        );
    return indexed
      .order("desc")
      .take(status === "pending" ? PENDING_LIMIT : 12);
  };
}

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

    const activeSeason = seasons.find((s) => s.isActive && !s.nhlOnly);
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

async function pendingProposal(
  ctx: MutationCtx,
  id: Id<"tradeProposals">,
  action: "accept" | "decline" | "cancel",
) {
  const user = await requireMarketOwner(ctx);
  const proposal = await ctx.db.get(id);
  const cancel = action === "cancel";
  if (
    !proposal ||
    user.ownerId !==
      (cancel ? proposal.proposerOwnerId : proposal.recipientOwnerId)
  ) {
    throw new Error(
      `Only the ${cancel ? "proposing" : "receiving"} owner can ${action} this trade offer.`,
    );
  }
  const now = Date.now();
  if (proposal.status !== "pending")
    throw new Error(`This trade offer is already ${proposal.status}.`);
  if (proposal.expiresAt <= now)
    throw new Error("This trade offer has expired.");
  return { user, proposal, now };
}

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
