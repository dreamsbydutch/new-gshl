import { readMarketRows } from "./lib/marketPlayer";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireMarketOwner } from "./lib/auth";
import {
  loadOwnerPlayers,
  loadOwnerResources,
  pickMarket,
  projectCandidate,
  publish,
  selectDisplayContract,
} from "./lib/tradeBlockReads";
import { activeFantasySeason } from "../src/lib/utils/domain/season-scope";

/** Badges need current listing IDs, without loading contracts, picks or team rosters. */
export const listedPlayerIds = query({
  args: { ownerId: v.optional(v.id("owners")) },
  handler: async (ctx, { ownerId }) => {
    await requireMarketOwner(ctx);
    const entries = ctx.db.query("tradeBlockEntries");
    const rows = await readMarketRows(
      ownerId
        ? entries.withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
        : entries,
      "Trade listings",
    );
    const ids = await Promise.all(
      rows.map(async ({ playerId, ownerId }) => {
        if (!playerId) return null;
        const player = await ctx.db.get(playerId);
        return player?.ownerId === ownerId ? String(playerId) : null;
      }),
    );
    return ids.filter((id) => id !== null);
  },
});

export const market = query({
  args: { includePicks: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await requireMarketOwner(ctx);
    const entries = await readMarketRows(
      ctx.db.query("tradeBlockEntries"),
      "Trade listings",
    );
    const listings = entries.filter(
      (l): l is typeof l & { playerId: Id<"players"> } => !!l.playerId,
    );
    const viewerOwnerId = user.ownerId ?? null;
    const ownerIds = [
      ...new Map(
        [
          ...listings.map((listing) => listing.ownerId),
          ...(viewerOwnerId ? [viewerOwnerId] : []),
        ].map((ownerId) => [String(ownerId), ownerId] as const),
      ).values(),
    ];
    const [ownerResources, seasons, allFranchises] = await Promise.all([
      loadOwnerResources(ctx, ownerIds),
      ctx.db.query("seasons").take(201),
      ctx.db.query("franchises").take(65),
    ]);
    const activeYear = Number(activeFantasySeason(seasons)?.year);
    const playerIds = [
      ...new Map(
        listings
          .map((listing) => listing.playerId)
          .map((playerId) => [String(playerId), playerId] as const),
      ).values(),
    ];
    const listedPlayers = new Map(
      (
        await Promise.all(
          playerIds.map(
            async (playerId) => [playerId, await ctx.db.get(playerId)] as const,
          ),
        )
      )
        .filter((entry): entry is readonly [Id<"players">, Doc<"players">] =>
          Boolean(entry[1]),
        )
        .map(([playerId, player]) => [String(playerId), player] as const),
    );
    const now = Date.now();

    const projectedListings = listings
      .map((listing) => {
        const player = listedPlayers.get(String(listing.playerId));
        const resources = ownerResources.get(String(listing.ownerId));
        if (!player || !resources || player.ownerId !== listing.ownerId) {
          return null;
        }
        const contract = selectDisplayContract(
          resources.contracts,
          listing.ownerId,
          listing.playerId,
          now,
        );
        return projectCandidate({
          player,
          activeYear,
          ownerId: listing.ownerId,
          contract,
          franchise: resources.franchise,
          listing,
        });
      })
      .filter(
        (listing): listing is NonNullable<typeof listing> => listing !== null,
      )
      .sort(
        (left, right) =>
          (right.currentRating ?? -1) - (left.currentRating ?? -1) ||
          left.fullName.localeCompare(right.fullName),
      );

    let candidates: ReturnType<typeof projectCandidate>[] = [];
    if (viewerOwnerId) {
      const resources = ownerResources.get(String(viewerOwnerId));
      const listingByPlayerId = new Map(
        listings
          .filter((listing) => listing.ownerId === viewerOwnerId)
          .map((listing) => [String(listing.playerId), listing]),
      );
      if (resources) {
        candidates = await loadOwnerPlayers(
          ctx,
          viewerOwnerId,
          resources,
          activeYear,
          listingByPlayerId,
          now,
        );
      }
    }

    const partners = [
      ...new Map(
        allFranchises
          .filter(
            (franchise) =>
              franchise.isActive &&
              (!viewerOwnerId || franchise.ownerId !== viewerOwnerId),
          )
          .map((franchise) => [
            String(franchise.ownerId),
            {
              ownerId: String(franchise.ownerId),
              team: {
                name: franchise.name,
                abbr: franchise.abbr,
                logoUrl: franchise.logoUrl ?? null,
              },
            },
          ]),
      ).values(),
    ].sort((left, right) => left.team.name.localeCompare(right.team.name));

    const viewerFranchise = viewerOwnerId
      ? (ownerResources.get(String(viewerOwnerId))?.franchise ?? null)
      : null;

    return {
      viewerOwnerId: viewerOwnerId ? String(viewerOwnerId) : null,
      viewerTeam: viewerFranchise
        ? {
            name: viewerFranchise.name,
            abbr: viewerFranchise.abbr,
            logoUrl: viewerFranchise.logoUrl ?? null,
          }
        : null,
      canManage:
        user.role === "commissioner" ||
        (user.role === "owner" && Boolean(viewerOwnerId)),
      isCommissioner: user.role === "commissioner",
      partners,
      picks: args.includePicks
        ? await pickMarket(ctx, viewerOwnerId, entries, seasons)
        : [],
      listings: projectedListings,
      candidates,
    };
  },
});

export const partnerAssets = query({
  args: { partnerOwnerId: v.id("owners") },
  handler: async (ctx, args) => {
    await requireMarketOwner(ctx);
    const [ownerResources, seasons, ownerEntries] = await Promise.all([
      loadOwnerResources(ctx, [args.partnerOwnerId]),
      ctx.db.query("seasons").take(201),
      ctx.db
        .query("tradeBlockEntries")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", args.partnerOwnerId))
        .take(101),
    ]);
    const resources = ownerResources.get(String(args.partnerOwnerId));
    const activeYear = Number(activeFantasySeason(seasons)?.year);
    const listedByPlayerId = new Map(
      ownerEntries.flatMap((entry) =>
        entry.playerId ? [[String(entry.playerId), entry] as const] : [],
      ),
    );
    const now = Date.now();
    const [players, picks] = await Promise.all([
      resources
        ? loadOwnerPlayers(
            ctx,
            args.partnerOwnerId,
            resources,
            activeYear,
            listedByPlayerId,
            now,
          )
        : [],
      pickMarket(ctx, args.partnerOwnerId, ownerEntries, seasons, true),
    ]);
    return {
      ownerId: String(args.partnerOwnerId),
      team: {
        name: resources?.franchise?.name ?? "Unknown team",
        abbr: resources?.franchise?.abbr ?? "",
        logoUrl: resources?.franchise?.logoUrl ?? null,
      },
      players,
      picks,
    };
  },
});

const asset = v.union(
  v.object({ playerId: v.id("players"), note: v.optional(v.string()) }),
  v.object({ pickId: v.id("draftPicks"), note: v.optional(v.string()) }),
);

export const save = mutation({
  args: { playerId: v.id("players"), note: v.optional(v.string()) },
  handler: async (ctx, args) => (await publish(ctx, [args]))[0]!,
});
export const saveBatch = mutation({
  args: { items: v.array(asset) },
  handler: async (ctx, args) => publish(ctx, args.items),
});

export const remove = mutation({
  args: { listingId: v.id("tradeBlockEntries") },
  handler: async (ctx, args) => {
    const { ownerId } = await requireMarketOwner(ctx);
    const listing = await ctx.db.get(args.listingId);
    if (!listing) return null;
    if (listing.ownerId !== ownerId) throw new Error("Forbidden");
    await ctx.db.delete(listing._id);
    return listing._id;
  },
});
