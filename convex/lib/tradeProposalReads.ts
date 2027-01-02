import type {
  EnrichedProposalAsset,
  PackageAssets,
} from "./types/tradeProposalReads";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { activeOwnerFranchise, requireMarketOwner } from "./auth";
import { emitNotification as emitSharedNotification } from "./notificationEvents";
import { utcTimestampToDateKey } from "./timestamps";
import { toNullableNumber } from "../../src/lib/utils/core/data";
import { activeFantasySeason } from "../../src/lib/utils/domain/season-scope";

export const PROPOSAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const RECENT_RESOLVED_MS = 14 * 24 * 60 * 60 * 1000;

export const PENDING_LIMIT = 50;

export function requireBothSides(offer: PackageAssets) {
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

export function packageKey(offer: PackageAssets) {
  return JSON.stringify(
    [
      offer.proposerPlayerIds,
      offer.recipientPlayerIds,
      offer.proposerPickIds,
      offer.recipientPickIds,
    ].map((ids) => [...ids].sort()),
  );
}

export async function resolveActiveSeasonAndTeams(
  ctx: QueryCtx | MutationCtx,
  franchiseA: Doc<"franchises">,
  ownerBId: Id<"owners">,
) {
  const [seasons, franchiseB] = await Promise.all([
    ctx.db.query("seasons").take(201),
    activeOwnerFranchise(ctx, ownerBId),
  ]);
  const season = activeFantasySeason(seasons);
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

export function summarizePackage(items: readonly string[]): string {
  if (!items.length) return "no assets";
  if (items.length <= 3) return items.join(", ");
  return `${items.slice(0, 2).join(", ")} + ${items.length - 2} more`;
}

export async function emitTradeNotification(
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

export function projectProposal(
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

export function proposalReader(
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

export async function pendingProposal(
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
