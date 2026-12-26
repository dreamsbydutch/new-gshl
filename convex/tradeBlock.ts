import { projectMarketPlayer } from "./lib/marketPlayer";
import { toNullableNumber } from "../src/lib/utils/core/data";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireMarketOwner } from "./lib/auth";
import { scheduledFunctionsEnabled } from "./lib/scheduling";
import {
  getTorontoDate,
  isPendingTradeDraft,
  isPlayingContract,
} from "../src/lib/utils/domain/contracts";
import { emitNotification } from "./lib/notificationEvents";
import { toUtcTimestamp, utcTimestampToDateKey } from "./lib/timestamps";
import { isTradeablePick } from "./lib/tradeTransaction";
import { normalizeTradeBlockNote } from "../src/lib/utils/features/trade-block";

function isEligibleContract(
  contract: Doc<"contracts">,
  ownerId: Id<"owners">,
  now: number,
) {
  if (contract.ownerId !== ownerId || !isPlayingContract(contract)) {
    return false;
  }

  const expiry = utcTimestampToDateKey(
    contract.expiryDate ?? contract.capHitEndDate,
  );
  return expiry !== null && expiry >= getTorontoDate(new Date(now));
}

function selectDisplayContract(
  contracts: readonly Doc<"contracts">[],
  ownerId: Id<"owners">,
  playerId: Id<"players">,
  now: number,
) {
  return contracts
    .filter(
      (contract) =>
        contract.playerId === playerId &&
        isEligibleContract(contract, ownerId, now),
    )
    .sort((left, right) => {
      const leftStart =
        toUtcTimestamp(left.startDate) ?? Number.MAX_SAFE_INTEGER;
      const rightStart =
        toUtcTimestamp(right.startDate) ?? Number.MAX_SAFE_INTEGER;
      return leftStart - rightStart;
    })[0];
}

async function loadOwnerResources(
  ctx: QueryCtx,
  ownerIds: readonly Id<"owners">[],
) {
  const entries = await Promise.all(
    ownerIds.map(async (ownerId) => {
      const [contracts, franchises] = await Promise.all([
        ctx.db
          .query("contracts")
          .withIndex("by_ownerId", (range) => range.eq("ownerId", ownerId))
          .collect(),
        ctx.db
          .query("franchises")
          .withIndex("by_ownerId", (range) => range.eq("ownerId", ownerId))
          .collect(),
      ]);
      return [
        String(ownerId),
        {
          contracts,
          franchise:
            franchises.find((franchise) => franchise.isActive) ??
            franchises[0] ??
            null,
        },
      ] as const;
    }),
  );
  return new Map(entries);
}

function projectCandidate(options: {
  player: Doc<"players">;
  activeYear?: number;
  ownerId: Id<"owners">;
  contract?: Doc<"contracts">;
  franchise: Doc<"franchises"> | null;
  listing?: Doc<"tradeBlockEntries">;
}) {
  const { player, ownerId, contract, franchise, listing } = options;
  const expiry = utcTimestampToDateKey(
    contract?.expiryDate ?? contract?.capHitEndDate,
  );
  const term = Number(contract?.contractLength);
  const yearsLeft =
    expiry && options.activeYear
      ? Math.max(1, Number(expiry.slice(0, 4)) - options.activeYear + 1)
      : null;
  return {
    listingId: listing ? String(listing._id) : null,
    ownerId: String(ownerId),
    ...projectMarketPlayer(player),
    baseSalary: toNullableNumber(player.salary),
    isSignable: Boolean(player.isSignable),
    isUnderContract: Boolean(contract),
    expiryStatus: contract?.expiryStatus ?? null,
    contractSalary:
      contract?.contractSalary != null ? Number(contract.contractSalary) : null,
    yearsRemaining:
      yearsLeft != null && term > 0 ? Math.min(term, yearsLeft) : yearsLeft,
    capHit: contract
      ? Number(contract.capHit ?? contract.contractSalary ?? 0)
      : null,
    contractLength: contract ? Number(contract.contractLength ?? 0) : null,
    expiryDate: contract
      ? utcTimestampToDateKey(contract.capHitEndDate ?? contract.expiryDate)
      : null,
    team: {
      name: franchise?.name ?? "Unknown team",
      abbr: franchise?.abbr ?? "",
      logoUrl: franchise?.logoUrl ?? null,
    },
    note: listing?.note ?? null,
    listedAt: listing?.createdAt ?? null,
    updatedAt: listing?.updatedAt ?? null,
  };
}

function upcomingDrafts(seasons: Doc<"seasons">[]) {
  const now = Date.now();
  const today = getTorontoDate(new Date(now));
  return seasons
    .filter(
      (s) =>
        !s.nhlOnly &&
        isPendingTradeDraft(
          utcTimestampToDateKey(s.startDate),
          toUtcTimestamp(s.draftStartAt),
          today,
          now,
        ),
    )
    .sort(
      (a, b) =>
        (toUtcTimestamp(a.draftStartAt ?? a.startDate) ?? 0) -
        (toUtcTimestamp(b.draftStartAt ?? b.startDate) ?? 0),
    )
    .slice(0, 2);
}

async function projectPick(
  ctx: QueryCtx,
  pick: Doc<"draftPicks">,
  drafts: Doc<"seasons">[],
  caches?: {
    teams?: Map<Id<"teams">, Doc<"teams"> | null>;
    franchises?: Map<Id<"franchises">, Doc<"franchises"> | null>;
  },
) {
  const season = drafts.find((s) => s._id === pick.seasonId);
  if (!season || !pick.gshlTeamId || !isTradeablePick(pick)) return null;
  const getTeam = async (id: Id<"teams">) => {
    if (caches?.teams?.has(id)) return caches.teams.get(id) ?? null;
    const found = await ctx.db.get(id);
    caches?.teams?.set(id, found);
    return found;
  };
  const getFranchise = async (id: Id<"franchises">) => {
    if (caches?.franchises?.has(id)) return caches.franchises.get(id) ?? null;
    const found = await ctx.db.get(id);
    caches?.franchises?.set(id, found);
    return found;
  };
  const team = await getTeam(pick.gshlTeamId);
  if (team?.seasonId !== season._id) return null;
  const franchise = await getFranchise(team.franchiseId);
  if (!franchise) return null;
  const original =
    pick.originalTeamId && pick.originalTeamId !== team._id
      ? await getTeam(pick.originalTeamId)
      : null;
  const origin = original
    ? await getFranchise(original.franchiseId)
    : franchise;
  const label = [
    season.name || season.year,
    "Round " + pick.round,
    pick.pick != null ? "Pick " + pick.pick : null,
    origin?.abbr,
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
  return {
    pickId: String(pick._id),
    ownerId: String(franchise.ownerId),
    fullName: label,
    round: Number(pick.round),
    seasonId: String(season._id),
    draft: season.name || String(season.year),
    listingId: null,
    note: null,
    team: {
      name: franchise.name,
      abbr: franchise.abbr,
      logoUrl: franchise.logoUrl ?? null,
    },
  };
}

async function loadOwnerPicks(
  ctx: QueryCtx,
  ownerId: Id<"owners">,
  drafts: Doc<"seasons">[],
  listedByPickId: ReadonlyMap<string, Doc<"tradeBlockEntries">>,
) {
  const picks = new Map<string, Doc<"draftPicks">>();
  const franchises = await ctx.db
    .query("franchises")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .take(10);
  const caches = {
    teams: new Map<Id<"teams">, Doc<"teams"> | null>(),
    franchises: new Map<Id<"franchises">, Doc<"franchises"> | null>(
      franchises.map((f) => [f._id, f]),
    ),
  };
  for (const season of drafts) {
    for (const franchise of franchises) {
      const team = await ctx.db
        .query("teams")
        .withIndex("by_seasonId_franchiseId", (q) =>
          q.eq("seasonId", season._id).eq("franchiseId", franchise._id),
        )
        .unique();
      if (!team) continue;
      caches.teams.set(team._id, team);
      const held = await ctx.db
        .query("draftPicks")
        .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
        .take(101);
      for (const pick of held) picks.set(pick._id, pick);
    }
  }
  const results = await Promise.all(
    [...picks.values()].map(async (pick) => {
      const row = await projectPick(ctx, pick, drafts, caches);
      if (row?.ownerId !== String(ownerId)) return null;
      const listing = listedByPickId.get(String(pick._id));
      if (listing?.ownerId === row.ownerId) {
        return {
          ...row,
          listingId: String(listing._id),
          note: listing.note ?? null,
        };
      }
      return row;
    }),
  );
  return results
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort(
      (a, b) =>
        drafts.findIndex((s) => s._id === a.seasonId) -
          drafts.findIndex((s) => s._id === b.seasonId) ||
        a.round - b.round ||
        a.fullName.localeCompare(b.fullName),
    );
}

async function loadOwnerPlayers(
  ctx: QueryCtx,
  ownerId: Id<"owners">,
  resources: {
    contracts: Doc<"contracts">[];
    franchise: Doc<"franchises"> | null;
  },
  activeYear: number,
  listedByPlayerId: ReadonlyMap<string, Doc<"tradeBlockEntries">>,
  now: number,
) {
  const players = await ctx.db
    .query("players")
    .withIndex("by_ownerId", (range) => range.eq("ownerId", ownerId))
    .take(101);
  return players
    .map((player) => {
      const contract = selectDisplayContract(
        resources.contracts,
        ownerId,
        player._id,
        now,
      );
      return projectCandidate({
        player,
        activeYear,
        ownerId,
        contract,
        franchise: resources.franchise,
        listing: listedByPlayerId.get(String(player._id)),
      });
    })
    .sort((left, right) => left.fullName.localeCompare(right.fullName));
}

async function pickMarket(
  ctx: QueryCtx,
  viewer: Id<"owners"> | null,
  listings: Doc<"tradeBlockEntries">[],
  seasons: Doc<"seasons">[],
) {
  const drafts = upcomingDrafts(seasons);
  const picks = new Map<string, Doc<"draftPicks">>();
  const listed = new Map(
    listings.flatMap((l) => (l.pickId ? [[l.pickId, l] as const] : [])),
  );
  const fetchedListedPicks = await Promise.all(
    [...listed.keys()].map((id) => ctx.db.get(id)),
  );
  for (const pick of fetchedListedPicks) {
    if (pick) picks.set(pick._id, pick);
  }
  const caches = {
    teams: new Map<Id<"teams">, Doc<"teams"> | null>(),
    franchises: new Map<Id<"franchises">, Doc<"franchises"> | null>(),
  };
  if (viewer) {
    const franchises = await ctx.db
      .query("franchises")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", viewer))
      .take(10);
    for (const franchise of franchises) caches.franchises.set(franchise._id, franchise);
    for (const season of drafts)
      for (const franchise of franchises) {
        const team = await ctx.db
          .query("teams")
          .withIndex("by_seasonId_franchiseId", (q) =>
            q.eq("seasonId", season._id).eq("franchiseId", franchise._id),
          )
          .unique();
        if (!team) continue;
        caches.teams.set(team._id, team);
        const held = await ctx.db
          .query("draftPicks")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
          .take(101);
        for (const pick of held) picks.set(pick._id, pick);
      }
  }
  const results = await Promise.all(
    [...picks.values()].map(async (pick) => {
      const row = await projectPick(ctx, pick, drafts, caches);
      if (!row) return null;
      const listing = listed.get(pick._id);
      if (listing?.ownerId === row.ownerId)
        return {
          ...row,
          listingId: String(listing._id),
          note: listing.note ?? null,
        };
      return row.ownerId === viewer ? row : null;
    }),
  );
  return results
    .filter((row) => row !== null)
    .sort(
      (a, b) =>
        drafts.findIndex((s) => s._id === a.seasonId) -
          drafts.findIndex((s) => s._id === b.seasonId) ||
        a.round - b.round ||
        a.fullName.localeCompare(b.fullName),
    );
}

/** Badges need current listing IDs, without loading contracts, picks or team rosters. */
export const listedPlayerIds = query({
  args: { ownerId: v.optional(v.id("owners")) },
  handler: async (ctx, { ownerId }) => {
    await requireMarketOwner(ctx);
    const entries = ctx.db.query("tradeBlockEntries");
    const rows = ownerId
      ? await entries
          .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
          .collect()
      : await entries.collect();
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
    const entries = await ctx.db.query("tradeBlockEntries").collect();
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
    const activeYear = Number(
      seasons.find((s) => s.isActive && !s.nhlOnly)?.year,
    );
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
          (right.overallRating ?? -1) - (left.overallRating ?? -1) ||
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
    const activeYear = Number(
      seasons.find((s) => s.isActive && !s.nhlOnly)?.year,
    );
    const drafts = upcomingDrafts(seasons);
    const listedByPlayerId = new Map(
      ownerEntries.flatMap((entry) =>
        entry.playerId ? [[String(entry.playerId), entry] as const] : [],
      ),
    );
    const listedByPickId = new Map(
      ownerEntries.flatMap((entry) =>
        entry.pickId ? [[String(entry.pickId), entry] as const] : [],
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
      loadOwnerPicks(ctx, args.partnerOwnerId, drafts, listedByPickId),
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

async function publish(
  ctx: MutationCtx,
  items: Array<
    ({ playerId: Id<"players"> } | { pickId: Id<"draftPicks"> }) & {
      note?: string;
    }
  >,
) {
  const { ownerId } = await requireMarketOwner(ctx);
  if (!items.length || items.length > 100)
    throw Error("Select between 1 and 100 assets.");
  const drafts = items.some((item) => "pickId" in item)
    ? upcomingDrafts(await ctx.db.query("seasons").take(201))
    : [];
  const seen = new Set<string>();
  const validated = await Promise.all(
    items.map(async (item) => {
      const note = normalizeTradeBlockNote(item.note);
      const id = "pickId" in item ? item.pickId : item.playerId;
      if (seen.has(id)) throw Error("Select each asset only once.");
      seen.add(id);
      if ("pickId" in item) {
        const pick = await ctx.db.get(item.pickId);
        const row = pick && (await projectPick(ctx, pick, drafts));
        if (row?.ownerId !== ownerId)
          throw Error(
            "Choose an available pick you own in the next two drafts.",
          );
        const existing = await ctx.db
          .query("tradeBlockEntries")
          .withIndex("by_pickId", (q) => q.eq("pickId", item.pickId))
          .first();
        return {
          asset: { pickId: item.pickId },
          name: row.fullName,
          note,
          existing,
        };
      }
      const player = await ctx.db.get(item.playerId);
      if (player?.ownerId !== ownerId)
        throw Error("Only players on your roster can be listed.");
      const existing = await ctx.db
        .query("tradeBlockEntries")
        .withIndex("by_ownerId_playerId", (q) =>
          q.eq("ownerId", ownerId).eq("playerId", item.playerId),
        )
        .first();
      return {
        asset: { playerId: item.playerId },
        name: player.fullName,
        note,
        existing,
      };
    }),
  );
  const now = Date.now();
  const ids: Id<"tradeBlockEntries">[] = [];
  const added: string[] = [];
  for (const { existing, asset, note, name } of validated) {
    if (existing?.ownerId === ownerId) {
      await ctx.db.patch(existing._id, { note, updatedAt: now });
      ids.push(existing._id);
    } else {
      if (existing) await ctx.db.delete(existing._id);
      const id = await ctx.db.insert("tradeBlockEntries", {
        ownerId,
        ...asset,
        note,
        createdAt: now,
        updatedAt: now,
      });
      ids.push(id);
      added.push(name);
    }
  }
  if (added.length && scheduledFunctionsEnabled()) {
    await emitNotification(ctx, {
      key: `trade-block:${String(ownerId)}:${now}`,
      category: "trade_block",
      title: "New trade block listing",
      body:
        added.length === 1
          ? added[0] + " is available from the trade block."
          : added.length + " new assets are available on the trade block.",
      href: "/lockerroom?view=tradeBlock",
      excludeOwnerId: ownerId,
      expiresAt: now + 7 * 86400000,
    });
  }
  return ids;
}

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
