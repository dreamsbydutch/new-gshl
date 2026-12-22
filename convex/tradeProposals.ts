import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { requireActiveUser } from "./lib/auth";
import { scheduleAfter, scheduledFunctionsEnabled } from "./lib/scheduling";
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

async function resolveActiveSeasonAndTeams(
  ctx: QueryCtx | MutationCtx,
  ownerAId: Id<"owners">,
  ownerBId: Id<"owners">,
) {
  const seasons = await ctx.db.query("seasons").take(201);
  const season = seasons.find((s) => s.isActive && !s.nhlOnly);
  if (!season) throw new Error("No active GSHL season found.");

  const [teams, franchises] = await Promise.all([
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .take(65),
    ctx.db.query("franchises").take(501),
  ]);
  const franchiseById = new Map(franchises.map((f) => [f._id, f]));
  const teamByOwner = new Map<
    Id<"owners">,
    { team: Doc<"teams">; franchise: Doc<"franchises"> }
  >();
  for (const team of teams) {
    const franchise = franchiseById.get(team.franchiseId);
    if (franchise?.ownerId) {
      teamByOwner.set(franchise.ownerId, { team, franchise });
    }
  }
  const entryA = teamByOwner.get(ownerAId);
  const entryB = teamByOwner.get(ownerBId);
  if (!entryA || !entryB) {
    throw new Error("Both owners must have an active team this season.");
  }
  return { season, entryA, entryB };
}

function summarizePackage(items: readonly string[]): string {
  if (!items.length) return "no assets";
  if (items.length <= 3) return items.join(", ");
  return `${items.slice(0, 2).join(", ")} + ${items.length - 2} more`;
}

async function emitNotification(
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
  const eventId = await ctx.db.insert("notificationEvents", {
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
    createdAt: event.now,
    expiresAt: event.now + 7 * 24 * 60 * 60 * 1000,
  });
  if (scheduledFunctionsEnabled()) {
    await scheduleAfter(ctx, 0, internal.notifications.fanOut, {
      eventId,
      cursor: null,
    });
  } else if (event.ownerId) {
    const recipients = await ctx.db
      .query("authUsers")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", event.ownerId))
      .take(10);
    for (const user of recipients) {
      if (user.status !== "active" || user.role === "viewer") continue;
      await ctx.db.insert("notifications", {
        userId: user._id,
        eventId,
        category: event.category,
        title: event.title.slice(0, 100),
        body: event.body.slice(0, 500),
        href: event.href,
        inbox: true,
        read: false,
        createdAt: event.now,
      });
    }
  }
}

type EnrichedProposalAsset =
  | {
      kind: "player";
      id: string;
      fullName: string;
      posGroup: string;
      nhlPos: string[];
      nhlTeam: string[];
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

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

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
    const yearsRemaining =
      expiry && activeYear
        ? Math.max(1, Number(expiry.slice(0, 4)) - activeYear + 1)
        : null;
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
      nhlTeam: player?.nhlTeam ?? [],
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

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireActiveUser(ctx);
    const viewerOwnerId = user.ownerId;
    if (!viewerOwnerId) {
      return { incoming: [], outgoing: [], recent: [] };
    }
    const now = Date.now();
    const cutoff = now - RECENT_RESOLVED_MS;
    const [
      incomingPending,
      outgoingPending,
      incomingAccepted,
      outgoingAccepted,
      incomingDeclined,
      outgoingDeclined,
    ] = await Promise.all([
      ctx.db
        .query("tradeProposals")
        .withIndex("by_recipientOwnerId_status", (q) =>
          q.eq("recipientOwnerId", viewerOwnerId).eq("status", "pending"),
        )
        .take(50),
      ctx.db
        .query("tradeProposals")
        .withIndex("by_proposerOwnerId_status", (q) =>
          q.eq("proposerOwnerId", viewerOwnerId).eq("status", "pending"),
        )
        .take(50),
      ctx.db
        .query("tradeProposals")
        .withIndex("by_recipientOwnerId_status", (q) =>
          q.eq("recipientOwnerId", viewerOwnerId).eq("status", "accepted"),
        )
        .order("desc")
        .take(10),
      ctx.db
        .query("tradeProposals")
        .withIndex("by_proposerOwnerId_status", (q) =>
          q.eq("proposerOwnerId", viewerOwnerId).eq("status", "accepted"),
        )
        .order("desc")
        .take(10),
      ctx.db
        .query("tradeProposals")
        .withIndex("by_recipientOwnerId_status", (q) =>
          q.eq("recipientOwnerId", viewerOwnerId).eq("status", "declined"),
        )
        .order("desc")
        .take(10),
      ctx.db
        .query("tradeProposals")
        .withIndex("by_proposerOwnerId_status", (q) =>
          q.eq("proposerOwnerId", viewerOwnerId).eq("status", "declined"),
        )
        .order("desc")
        .take(10),
    ]);

    const activeIncoming = incomingPending
      .filter((p) => p.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    const activeOutgoing = outgoingPending
      .filter((p) => p.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    const activeRecent = [
      ...incomingAccepted,
      ...outgoingAccepted,
      ...incomingDeclined,
      ...outgoingDeclined,
    ]
      .filter((p) => p.updatedAt >= cutoff)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 12);

    const allDocs = [...activeIncoming, ...activeOutgoing, ...activeRecent];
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
    const uniqueOwnerIds = [
      ...new Set(
        allDocs.flatMap((doc) => [doc.proposerOwnerId, doc.recipientOwnerId]),
      ),
    ];

    const [seasons, playerDocs, pickDocs, ownerContracts] = await Promise.all([
      ctx.db.query("seasons").take(201),
      Promise.all(uniquePlayerIds.map((id) => ctx.db.get(id))),
      Promise.all(uniquePickIds.map((id) => ctx.db.get(id))),
      Promise.all(
        uniqueOwnerIds.map((ownerId) =>
          ctx.db
            .query("contracts")
            .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
            .take(200),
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
    for (const contract of ownerContracts.flat()) {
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
    const user = await requireActiveUser(ctx);
    if (
      !user.ownerId ||
      (user.role !== "owner" && user.role !== "commissioner")
    ) {
      throw new Error("Only active team owners can propose trades.");
    }
    const proposerOwnerId = user.ownerId;
    if (proposerOwnerId === args.recipientOwnerId) {
      throw new Error("Choose another team as your trade partner.");
    }
    const note = (args.note ?? "").trim().slice(0, MAX_NOTE_LENGTH);
    const now = Date.now();
    const effectiveDate = getTorontoDate(new Date(now));

    const { season, entryA, entryB } = await resolveActiveSeasonAndTeams(
      ctx,
      proposerOwnerId,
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
    const plan = await prepareTrade(ctx, request);

    const proposerAssetsSummary = [
      ...plan.preview.players
        .filter((p) => p.fromTeamId === entryA.team._id)
        .map((p) => p.playerName),
      ...plan.preview.picks
        .filter((p) => p.fromTeamId === entryA.team._id)
        .map((p) => p.label),
    ];
    const recipientAssetsSummary = [
      ...plan.preview.players
        .filter((p) => p.fromTeamId === entryB.team._id)
        .map((p) => p.playerName),
      ...plan.preview.picks
        .filter((p) => p.fromTeamId === entryB.team._id)
        .map((p) => p.label),
    ];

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
    await emitNotification(ctx, {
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
    const user = await requireActiveUser(ctx);
    const proposal = await ctx.db.get(args.proposalId);
    if (!proposal) throw new Error("Trade proposal not found.");
    if (!user.ownerId || user.ownerId !== proposal.recipientOwnerId) {
      throw new Error("Only the receiving owner can accept this trade offer.");
    }
    const now = Date.now();
    if (proposal.status !== "pending") {
      throw new Error(`This trade offer is already ${proposal.status}.`);
    }
    if (proposal.expiresAt <= now) {
      await ctx.db.patch(proposal._id, { status: "expired", updatedAt: now });
      throw new Error("This trade offer has expired.");
    }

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
    const plan = await prepareTrade(ctx, request);
    const requestId = `proposal:${String(proposal._id)}`;
    const fingerprint = tradeFingerprint(request);

    const tradeId = await executePreparedTrade(ctx, {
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

    // Auto-expire any other pending proposals referencing any traded player or pick.
    const movedPlayerIds = new Set<string>([
      ...proposal.proposerPlayerIds.map(String),
      ...proposal.recipientPlayerIds.map(String),
    ]);
    const movedPickIds = new Set<string>([
      ...proposal.proposerPickIds.map(String),
      ...proposal.recipientPickIds.map(String),
    ]);
    const otherPending = await ctx.db
      .query("tradeProposals")
      .withIndex("by_seasonId_status", (q) =>
        q.eq("seasonId", proposal.seasonId).eq("status", "pending"),
      )
      .take(100);
    for (const candidate of otherPending) {
      if (candidate._id === proposal._id) continue;
      const overlaps =
        candidate.proposerPlayerIds.some((id) => movedPlayerIds.has(String(id))) ||
        candidate.recipientPlayerIds.some((id) => movedPlayerIds.has(String(id))) ||
        candidate.proposerPickIds.some((id) => movedPickIds.has(String(id))) ||
        candidate.recipientPickIds.some((id) => movedPickIds.has(String(id)));
      if (overlaps) {
        await ctx.db.patch(candidate._id, {
          status: "expired",
          responseNote: "Expired because an included asset was traded.",
          updatedAt: now,
        });
      }
    }

    const dealBody = `${proposal.proposerTeamName} traded ${summarizePackage(proposal.proposerAssetsSummary)} to ${proposal.recipientTeamName} for ${summarizePackage(proposal.recipientAssetsSummary)}.`;

    // Notify proposing owner immediately.
    await emitNotification(ctx, {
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
    await emitNotification(ctx, {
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
    const user = await requireActiveUser(ctx);
    const proposal = await ctx.db.get(args.proposalId);
    if (!proposal) throw new Error("Trade proposal not found.");
    if (!user.ownerId || user.ownerId !== proposal.recipientOwnerId) {
      throw new Error("Only the receiving owner can decline this trade offer.");
    }
    if (proposal.status !== "pending") {
      throw new Error(`This trade offer is already ${proposal.status}.`);
    }
    const now = Date.now();
    const responseNote = (args.responseNote ?? "").trim().slice(0, MAX_NOTE_LENGTH);
    await ctx.db.patch(proposal._id, {
      status: "declined",
      responseNote: responseNote || undefined,
      respondedBy: user._id,
      updatedAt: now,
    });

    const recipientTeam = await ctx.db.get(proposal.recipientTeamId);
    await emitNotification(ctx, {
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
    const user = await requireActiveUser(ctx);
    const proposal = await ctx.db.get(args.proposalId);
    if (!proposal) throw new Error("Trade proposal not found.");
    if (!user.ownerId || user.ownerId !== proposal.proposerOwnerId) {
      throw new Error("Only the proposing owner can cancel this trade offer.");
    }
    if (proposal.status !== "pending") {
      throw new Error(`This trade offer is already ${proposal.status}.`);
    }
    await ctx.db.patch(proposal._id, {
      status: "cancelled",
      updatedAt: Date.now(),
    });
  },
});
