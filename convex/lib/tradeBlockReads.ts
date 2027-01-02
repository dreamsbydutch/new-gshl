import type { Doc, Id } from "../_generated/dataModel";
import {
  getTorontoDate,
  isPlayingContract,
} from "../../src/lib/utils/domain/contracts";
import { toUtcTimestamp, utcTimestampToDateKey } from "./timestamps";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { projectMarketPlayer } from "./marketPlayer";
import { toNullableNumber } from "../../src/lib/utils/core/data";
import { isTradeablePick, pendingTradeDrafts } from "./tradeTransaction";
import { requireMarketOwner } from "./auth";
import { normalizeTradeBlockNote } from "../../src/lib/utils/features/trade-block";
import { scheduledFunctionsEnabled } from "./scheduling";
import { emitNotification } from "./notificationEvents";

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

export function selectDisplayContract(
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

export async function loadOwnerResources(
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

export function projectCandidate(options: {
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
  return pendingTradeDrafts(seasons, getTorontoDate());
}

async function projectPick(
  ctx: QueryCtx,
  pick: Doc<"draftPicks">,
  drafts: Doc<"seasons">[],
  caches?: {
    teams?: Map<Id<"teams">, Promise<Doc<"teams"> | null>>;
    franchises?: Map<Id<"franchises">, Promise<Doc<"franchises"> | null>>;
  },
) {
  const season = drafts.find((s) => s._id === pick.seasonId);
  if (!season || !pick.gshlTeamId || !isTradeablePick(pick)) return null;
  const getTeam = (id: Id<"teams">) => {
    const result = caches?.teams?.get(id) ?? ctx.db.get(id);
    caches?.teams?.set(id, result);
    return result;
  };
  const getFranchise = (id: Id<"franchises">) => {
    const result = caches?.franchises?.get(id) ?? ctx.db.get(id);
    caches?.franchises?.set(id, result);
    return result;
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

export async function loadOwnerPlayers(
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

export async function pickMarket(
  ctx: QueryCtx,
  viewer: Id<"owners"> | null,
  listings: Doc<"tradeBlockEntries">[],
  seasons: Doc<"seasons">[],
  ownerOnly = false,
) {
  const drafts = upcomingDrafts(seasons);
  const picks = new Map<string, Doc<"draftPicks">>();
  const listed = new Map(
    listings.flatMap((l) => (l.pickId ? [[l.pickId, l] as const] : [])),
  );
  const fetchedListedPicks = ownerOnly
    ? []
    : await Promise.all([...listed.keys()].map((id) => ctx.db.get(id)));
  for (const pick of fetchedListedPicks) {
    if (pick) picks.set(pick._id, pick);
  }
  const caches = {
    teams: new Map<Id<"teams">, Promise<Doc<"teams"> | null>>(),
    franchises: new Map<Id<"franchises">, Promise<Doc<"franchises"> | null>>(),
  };
  if (viewer) {
    const franchises = await ctx.db
      .query("franchises")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", viewer))
      .take(10);
    for (const franchise of franchises)
      caches.franchises.set(franchise._id, Promise.resolve(franchise));
    await Promise.all(
      drafts.flatMap((season) =>
        franchises.map(async (franchise) => {
          const team = await ctx.db
            .query("teams")
            .withIndex("by_seasonId_franchiseId", (q) =>
              q.eq("seasonId", season._id).eq("franchiseId", franchise._id),
            )
            .unique();
          if (!team) return;
          caches.teams.set(team._id, Promise.resolve(team));
          const held = await ctx.db
            .query("draftPicks")
            .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
            .take(101);
          for (const pick of held) picks.set(pick._id, pick);
        }),
      ),
    );
  }
  const results = await Promise.all(
    [...picks.values()].map(async (pick) => {
      const row = await projectPick(ctx, pick, drafts, caches);
      if (!row || (ownerOnly && row.ownerId !== viewer)) return null;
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

export async function publish(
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
