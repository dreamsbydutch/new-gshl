import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import { scheduleAt } from "./lib/scheduling";
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/prefer-optional-chain */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import {
  getUfaOfferGroupDeadline,
  isUfaOfferWindowOpen,
  resolveUfaSigningSeason,
} from "../src/lib/utils/features/ufa-deadline";
import { finiteNumber } from "../src/lib/utils/core/data";
import {
  activeOwnerFranchise,
  optionalActiveUser,
  requireMarketOwner,
  requireServerSecret,
} from "./lib/auth";
import { signContract } from "./lib/contractSigningTransaction";
import { SALARY_CAP } from "../src/lib/utils/domain/constants";
import { isDraftBoundAfterSecondContract } from "../src/lib/utils/domain/contracts";
import {
  calculateOdds,
  contractAffectsSeason,
  coveredSeasonIds,
  isUnsignedAfterSigningDeadline,
  queueDueGroups,
  resolveUfaPlayer,
} from "./lib/ufaResolution";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { unresolvedUfaOfferGroups } from "./lib/ufaReconciliation";
import { readOddsByGroup, storeBidOdds } from "./lib/ufaBidOdds";

const CAP = SALARY_CAP;
const resolutionOddsValidator = v.array(
  v.object({
    offerId: v.string(),
    probability: v.number(),
  }),
);
const factorSnapshotsValidator = v.array(
  v.object({
    offerId: v.string(),
    snapshot: v.string(),
  }),
);

export const pendingOfferCount = query({
  args: {},
  handler: async (ctx) => {
    const ownerId = (await optionalActiveUser(ctx))?.ownerId;
    if (!ownerId) return 0;
    const offers = await ctx.db
      .query("ufaOffers")
      .withIndex("by_owner_status", (q) =>
        q.eq("ownerId", ownerId).eq("status", "pending"),
      )
      .collect();
    const groups = await Promise.all(
      offers.map((offer) => ctx.db.get(offer.groupId)),
    );
    return groups.filter(
      (group) =>
        group && ["open", "failed", "resolving"].includes(group.status),
    ).length;
  },
});

export const publicState = query({
  args: {},
  handler: async (ctx) => {
    const db: any = ctx.db;
    const currentUser = await optionalActiveUser(ctx);
    const groups = (await unresolvedUfaOfferGroups(ctx)).sort(
      (left: any, right: any) =>
        finiteNumber(left._creationTime) - finiteNumber(right._creationTime),
    );
    const offerPages = await Promise.all(
      groups.map((group: any) =>
        db
          .query("ufaOffers")
          .withIndex("by_group", (q: any) => q.eq("groupId", group._id))
          .collect(),
      ),
    );
    const offers = offerPages
      .flat()
      .sort(
        (left: any, right: any) =>
          finiteNumber(left._creationTime) - finiteNumber(right._creationTime),
      );
    const oddsByGroup = await readOddsByGroup(ctx, groups, offers);
    return {
      groups: groups.map((group: any) => ({
        id: group._id,
        playerId: group.playerId,
        seasonId: group.seasonId,
        deadlineAt: group.deadlineAt,
        status: group.status,
      })),
      offers: offers.map((offer: any) => ({
        id: offer._id,
        groupId: offer.groupId,
        franchiseId: offer.franchiseId,
        contractLength: offer.contractLength,
        salary: offer.salary,
        status: offer.status,
        isMine: currentUser?.ownerId === offer.ownerId,
      })),
      oddsByGroup,
    };
  },
});

export const submitOffer = mutation({
  args: {
    serverSecret: v.optional(v.string()),
    ownerId: v.optional(v.id("owners")),
    playerId: v.string(),
    contractLength: v.number(),
  },
  handler: async (ctx, args) => {
    let ownerId = args.ownerId;
    if (args.serverSecret) {
      requireServerSecret(args.serverSecret);
    } else {
      const user = await requireMarketOwner(ctx);
      ownerId = user.ownerId;
    }
    if (!ownerId) throw new Error("No owner is linked to this account.");
    const db: any = ctx.db;
    if (![1, 2, 3].includes(args.contractLength))
      throw new Error("Contract length must be 1, 2, or 3 years.");
    const now = Date.now();
    const [player, seasons, ownerFranchises] = await Promise.all([
      resolveUfaPlayer(db, args.playerId),
      db.query("seasons").collect(),
      db
        .query("franchises")
        .withIndex("by_ownerId", (q: any) => q.eq("ownerId", ownerId))
        .collect(),
    ]);
    if (!player || !player.isActive)
      throw new Error("This player is no longer an eligible UFA.");
    const orderedSeasons = selectSeasonScope<Doc<"seasons">>(seasons).sort(
      (a, b) => finiteNumber(a.year) - finiteNumber(b.year),
    );
    const signingSeason = resolveUfaSigningSeason(seasons as Doc<"seasons">[]);
    if (!signingSeason) throw new Error("There is no active signing season.");
    const upcomingSeason =
      orderedSeasons[orderedSeasons.indexOf(signingSeason) + 1];
    if (
      !isUfaOfferWindowOpen(
        utcTimestampToDateKey(signingSeason.signingEndDate),
        upcomingSeason?.draftStartAt,
        now,
      )
    ) {
      throw new Error("Summer Free Agency is not open.");
    }
    const franchise = ownerFranchises.find(
      (candidate: any) => candidate.ownerId === ownerId && candidate.isActive,
    );
    const [playerContracts, ownerContracts, team] = await Promise.all([
      db
        .query("contracts")
        .withIndex("by_playerId", (q: any) => q.eq("playerId", player._id))
        .collect(),
      db
        .query("contracts")
        .withIndex("by_ownerId", (q: any) => q.eq("ownerId", ownerId))
        .collect(),
      franchise
        ? db
            .query("teams")
            .withIndex("by_seasonId_franchiseId", (q: any) =>
              q
                .eq("seasonId", signingSeason._id)
                .eq("franchiseId", franchise._id),
            )
            .first()
        : Promise.resolve(null),
    ]);
    if (
      !isUnsignedAfterSigningDeadline(
        player._id,
        signingSeason._id,
        playerContracts,
        orderedSeasons,
      )
    ) {
      throw new Error("This player is already under contract.");
    }
    if (
      isDraftBoundAfterSecondContract(
        String(player._id),
        signingSeason,
        playerContracts,
      )
    ) {
      throw new Error("This player must return to the draft.");
    }
    if (!franchise)
      throw new Error("Your account is not linked to an active franchise.");
    if (!team)
      throw new Error(
        "Your franchise does not have a team in the signing season.",
      );
    const salary = Math.round(finiteNumber(player.salary, 0) * 1.25);
    if (salary <= 0)
      throw new Error("This player does not have a valid salary.");

    let group = await db
      .query("ufaOfferGroups")
      .withIndex("by_player_season", (q: any) =>
        q.eq("playerId", player._id).eq("seasonId", signingSeason._id),
      )
      .first();
    if (group) {
      const existingOffers = await db
        .query("ufaOffers")
        .withIndex("by_group", (q: any) => q.eq("groupId", group!._id))
        .collect();
      const sharedDeadlineAt = getUfaOfferGroupDeadline({
        submittedAt: now,
        existingDeadlineAt: group.deadlineAt,
        existingOfferSubmittedAt: existingOffers.map(
          (offer: any) => offer.submittedAt,
        ),
      });
      if (group.status !== "open" || sharedDeadlineAt <= now) {
        throw new Error("Offers for this player are closed.");
      }
      if (sharedDeadlineAt !== group.deadlineAt) {
        await db.patch(group._id, {
          deadlineAt: sharedDeadlineAt,
          updatedAt: now,
        });
        group = { ...group, deadlineAt: sharedDeadlineAt, updatedAt: now };
        await scheduleAt(ctx, sharedDeadlineAt, internal.ufa.resolveGroup, {
          groupId: group._id,
        });
      }
      const duplicate = existingOffers.find(
        (offer: any) => offer.franchiseId === franchise._id,
      );
      if (duplicate)
        throw new Error(
          "Your franchise has already made a binding offer to this player.",
        );
    }

    const signingIndex = orderedSeasons.findIndex(
      (season: any) => season._id === signingSeason._id,
    );
    const newCovered = orderedSeasons.slice(
      signingIndex + 1,
      signingIndex + 1 + args.contractLength,
    );
    if (newCovered.length !== args.contractLength)
      throw new Error("The required future seasons are not configured.");
    const pendingOffers = await db
      .query("ufaOffers")
      .withIndex("by_owner_status", (q: any) =>
        q.eq("ownerId", ownerId).eq("status", "pending"),
      )
      .collect();
    for (const season of newCovered) {
      const committed = ownerContracts
        .filter(
          (contract: any) =>
            contract.ownerId === ownerId &&
            contractAffectsSeason(contract, season, orderedSeasons),
        )
        .reduce(
          (sum: number, contract: any) =>
            sum +
            finiteNumber(
              contract.capHit,
              finiteNumber(contract.contractSalary),
            ),
          0,
        );
      const reserved = pendingOffers
        .filter((offer: any) => {
          const offerIndex = orderedSeasons.findIndex(
            (item: any) => item._id === offer.seasonId,
          );
          return orderedSeasons
            .slice(
              offerIndex + 1,
              offerIndex + 1 + finiteNumber(offer.contractLength),
            )
            .some((item: any) => item._id === season._id);
        })
        .reduce(
          (sum: number, offer: any) => sum + finiteNumber(offer.salary),
          0,
        );
      if (committed + reserved + salary > CAP) {
        throw new Error(
          `Your franchise does not have enough cap space for ${season.name ?? season.year}.`,
        );
      }
    }

    if (!group) {
      const deadlineAt = getUfaOfferGroupDeadline({ submittedAt: now });
      const groupId = await db.insert("ufaOfferGroups", {
        playerId: player._id,
        seasonId: signingSeason._id,
        deadlineAt,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      group = await db.get(groupId);
      await scheduleAt(ctx, deadlineAt, internal.ufa.resolveGroup, {
        groupId,
      });
    }
    if (!group) throw new Error("Unable to create the offer group.");
    const offerId = await db.insert("ufaOffers", {
      groupId: group._id,
      playerId: player._id,
      seasonId: signingSeason._id,
      ownerId,
      franchiseId: franchise._id,
      teamId: team._id,
      contractLength: args.contractLength,
      salary,
      status: "pending",
      submittedAt: now,
      updatedAt: now,
    });
    try {
      await storeBidOdds(ctx, [group]);
    } catch (error) {
      // The offer still stands; readers work the odds out until the next refresh.
      console.error("UFA odds could not be stored", error);
    }
    return { offerId, groupId: group._id, deadlineAt: group.deadlineAt };
  },
});

export const resolveGroup = internalAction({
  args: { groupId: v.id("ufaOfferGroups") },
  handler: async (ctx, args) => {
    try {
      const prepared = await ctx.runQuery(internal.ufa.prepareResolution, args);
      if (!prepared) return;
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      const roll = (values[0] ?? 0) / 2 ** 32;
      await ctx.runMutation(internal.ufa.finalizeGroup, {
        ...args,
        ...prepared,
        roll,
      });
    } catch (error) {
      await ctx.runMutation(internal.ufa.recordResolutionFailure, {
        ...args,
        reason: error instanceof Error ? error.message : "Resolution failed",
      });
    }
  },
});

export const prepareResolution = internalQuery({
  args: { groupId: v.id("ufaOfferGroups") },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group || group.status !== "open" || Date.now() < group.deadlineAt) {
      return null;
    }
    const { odds, factors } = await calculateOdds(ctx, group._id);
    if (!odds.length) throw new Error("No valid pending offers remain.");
    return {
      odds,
      factorSnapshots: odds.map((entry) => ({
        offerId: entry.offerId,
        snapshot: JSON.stringify(factors.get(entry.offerId) ?? {}),
      })),
    };
  },
});

export const recordResolutionFailure = internalMutation({
  args: {
    groupId: v.id("ufaOfferGroups"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group || group.status !== "open") return;
    await ctx.db.patch(group._id, {
      failureReason: args.reason,
      updatedAt: Date.now(),
    });
  },
});

export const finalizeGroup = internalMutation({
  args: {
    groupId: v.id("ufaOfferGroups"),
    roll: v.number(),
    odds: resolutionOddsValidator,
    factorSnapshots: factorSnapshotsValidator,
  },
  handler: async (ctx, args) => {
    const db: any = ctx.db;
    const group = await db.get(args.groupId);
    if (!group || group.status !== "open") return;
    if (Date.now() < group.deadlineAt) return;
    if (!args.odds.length) throw new Error("No valid pending offers remain.");
    let cumulative = 0;
    let winningId = args.odds.at(-1)!.offerId;
    for (const entry of args.odds) {
      cumulative += entry.probability;
      if (args.roll < cumulative) {
        winningId = entry.offerId;
        break;
      }
    }
    const offers = await db
      .query("ufaOffers")
      .withIndex("by_group", (q: any) => q.eq("groupId", group._id))
      .collect();
    const winningOffer = offers.find(
      (offer: any) =>
        String(offer._id) === winningId && offer.status === "pending",
    );
    const player = await db.get(group.playerId);
    const seasons = selectSeasonScope<Doc<"seasons">>(
      await db.query("seasons").collect(),
    ).sort((a, b) => finiteNumber(a.year) - finiteNumber(b.year));
    const signingIndex = seasons.findIndex(
      (season: any) => season._id === group.seasonId,
    );
    const startSeason = seasons[signingIndex + 1];
    if (
      !isUfaOfferWindowOpen(
        utcTimestampToDateKey(seasons[signingIndex]?.signingEndDate),
        startSeason?.draftStartAt,
      )
    ) {
      const now = Date.now();
      for (const offer of offers) {
        if (offer.status === "pending") {
          await db.patch(offer._id, { status: "lost", updatedAt: now });
        }
      }
      await db.patch(group._id, {
        status: "resolved",
        failureReason:
          "The UFA signing window closed before this offer resolved.",
        resolvedAt: now,
        updatedAt: now,
      });
      return;
    }
    const expirySeason =
      seasons[signingIndex + finiteNumber(winningOffer?.contractLength)];
    const priorContracts = player
      ? await db
          .query("contracts")
          .withIndex("by_playerId", (q: any) => q.eq("playerId", player._id))
          .collect()
      : [];
    if (
      !winningOffer ||
      !player ||
      !isUnsignedAfterSigningDeadline(
        player._id,
        group.seasonId,
        priorContracts,
        seasons,
      ) ||
      !seasons[signingIndex] ||
      isDraftBoundAfterSecondContract(
        String(player._id),
        seasons[signingIndex],
        priorContracts,
      ) ||
      !startSeason?.startDate ||
      !expirySeason?.endDate
    ) {
      throw new Error("The winning contract can no longer be created.");
    }
    const continuous = priorContracts.some(
      (contract: any) =>
        contract.playerId === player._id &&
        coveredSeasonIds(contract, seasons).includes(group.seasonId),
    );
    const winningFranchise = await activeOwnerFranchise(
      ctx,
      winningOffer.ownerId,
    );
    if (
      !winningFranchise ||
      winningFranchise._id !== winningOffer.franchiseId
    ) {
      throw new Error("The winning owner's franchise could not be resolved.");
    }
    await signContract(ctx, {
      playerId: player._id,
      franchiseId: winningFranchise._id,
      seasonId: group.seasonId,
      contractLength: winningOffer.contractLength,
      contractType: continuous ? "EXTENSION" : "STANDARD",
      contractSalary: winningOffer.salary,
      signingStatus: "UFA",
      expiryStatus: continuous ? "UFA" : "RFA",
      startDate: startSeason.startDate,
      expiryDate: expirySeason.endDate,
    });
    const finalOdds = new Map(
      args.odds.map((entry) => [entry.offerId, entry.probability]),
    );
    const factorByOfferId = new Map(
      args.factorSnapshots.map((entry) => [entry.offerId, entry.snapshot]),
    );
    const now = Date.now();
    for (const offer of offers) {
      await db.patch(offer._id, {
        status: offer._id === winningOffer._id ? "won" : "lost",
        odds: finalOdds.get(String(offer._id)) ?? offer.odds,
        factorSnapshot: factorByOfferId.get(String(offer._id)) ?? "{}",
        updatedAt: now,
      });
    }
    await db.patch(group._id, {
      status: "resolved",
      winningOfferId: winningOffer._id,
      finalOdds: JSON.stringify(args.odds),
      randomRoll: args.roll,
      failureReason: undefined,
      resolvedAt: now,
      updatedAt: now,
    });
  },
});

/** Bring every open bid's odds up to date. Costs one small read when no bids
 * are open. */
export const refreshOdds = internalMutation({
  args: {},
  handler: async (ctx) =>
    storeBidOdds(ctx, await unresolvedUfaOfferGroups(ctx)),
});

export const reconcileDueGroups = internalMutation({
  args: {},
  handler: queueDueGroups,
});

export const reconcile = mutation({
  args: { serverSecret: v.string() },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    return queueDueGroups(ctx);
  },
});
