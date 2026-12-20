import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireCommissioner } from "./lib/auth";
import {
  prepareTrade,
  tradeFingerprint,
  tradePickLabel,
  tradeCalendar,
  tradeSources,
  playingTradeContract,
  pendingTradeDrafts,
} from "./lib/tradeTransaction";
import type { Id } from "./_generated/dataModel";

import { utcTimestampToDateKey as day } from "./lib/timestamps";

import { tradeDraftWindow } from "../src/lib/utils/domain/trade-draft-window";
import { franchiseDraftInventory } from "../src/lib/utils/features/projected-franchise-drafts";
import { getTorontoDate } from "../src/lib/utils/domain/contracts";
import type { Contract } from "../src/lib/types/database";

import { rebuildTeamLineup } from "./lib/teamLineup";
import { projectTrade } from "./lib/tradeProjection";

const tradeArgs = {
  seasonId: v.id("seasons"),
  teamAId: v.id("teams"),
  teamBId: v.id("teams"),
  effectiveDate: v.string(),
  playerIdsA: v.array(v.id("players")),
  playerIdsB: v.array(v.id("players")),
  pickIdsA: v.array(v.id("draftPicks")),
  pickIdsB: v.array(v.id("draftPicks")),
  notes: v.string(),
};

export const recent = query({
  args: {
    seasonId: v.id("seasons"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const limit = Math.min(50, Math.max(1, Math.floor(args.limit ?? 25)));
    const trades = await ctx.db
      .query("trades")
      .withIndex("by_seasonId_effectiveDate", (q) =>
        q.eq("seasonId", args.seasonId),
      )
      .order("desc")
      .take(limit);
    return trades.map(projectTrade);
  },
});

export const catalog = query({
  args: {
    seasonId: v.id("seasons"),
    teamAId: v.id("teams"),
    teamBId: v.id("teams"),
    effectiveDate: v.string(),
  },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const source = await tradeSources(
      ctx,
      args.seasonId,
      args.teamAId,
      args.teamBId,
    );
    const owners = [source.franchiseA.ownerId, source.franchiseB.ownerId];
    const rosters = await Promise.all(
      owners.map((ownerId) =>
        ctx.db
          .query("players")
          .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
          .take(101),
      ),
    );
    if (rosters.some((roster) => roster.length === 101))
      throw Error("Team rosters exceed the supported trade scope");
    const roster = rosters.flat();
    const contracts = source.contracts.filter((c) =>
      playingTradeContract(c, args.effectiveDate),
    );
    const ids = [
      ...new Set([
        ...roster.map((p) => p._id),
        ...contracts.map((c) => c.playerId),
      ]),
    ];
    const players = (await Promise.all(ids.map((id) => ctx.db.get(id))))
      .flatMap((p) =>
        p?.isActive
          ? [
              {
                id: p._id,
                name: p.fullName,
                ownerId: p.ownerId ?? null,
                teamId: p.gshlTeamId ?? null,
                contractOwnerIds: [
                  ...new Set(
                    contracts
                      .filter((c) => c.playerId === p._id)
                      .map((c) => c.ownerId),
                  ),
                ],
              },
            ]
          : [],
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    const drafts = pendingTradeDrafts(source.futureSeasons, args.effectiveDate);
    const picks = source.picks.flatMap((p) => {
      const season = drafts.find((s) => s._id === p.seasonId);
      const team = source.teams.find((t) => t._id === p.gshlTeamId);
      return season &&
        team &&
        !p.playerId &&
        !p.isSigning &&
        p.onClockStartedAt == null &&
        p.onClockExpiresAt == null &&
        p.onClockEndedAt == null
        ? [
            {
              id: p._id,
              ownerId: source.ownerByFranchise.get(team.franchiseId)!,
              label: tradePickLabel(season.name, p, source.originNameByTeam),
            },
          ]
        : [];
    });
    return {
      players,
      picks,
      ownerAId: source.franchiseA.ownerId,
      ownerBId: source.franchiseB.ownerId,
    };
  },
});

export const preview = query({
  args: tradeArgs,
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    try {
      return { preview: (await prepareTrade(ctx, args)).preview, error: null };
    } catch (error) {
      return {
        preview: null,
        error:
          error instanceof Error
            ? error.message
            : "Trade preview is unavailable",
      };
    }
  },
});

export const record = mutation({
  args: { ...tradeArgs, requestId: v.string(), expectedVersion: v.string() },
  handler: async (ctx, args) => {
    const user = await requireCommissioner(ctx);
    if (!args.requestId.trim() || args.requestId.length > 128)
      throw Error("A valid trade request ID is required");
    const { requestId, expectedVersion, ...request } = args;
    const fingerprint = tradeFingerprint(request);
    const previous = await ctx.db
      .query("trades")
      .withIndex("by_requestId", (q) => q.eq("requestId", requestId))
      .unique();
    if (previous) {
      if (previous.fingerprint !== fingerprint)
        throw Error("This request ID belongs to another trade");
      return previous._id;
    }
    const plan = await prepareTrade(ctx, request);
    if (plan.version !== expectedVersion)
      throw Error(
        "Trade assets changed. Review the trade again before recording it.",
      );
    const now = Date.now();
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
      seasonId: args.seasonId,
      effectiveDate: args.effectiveDate,
      requestId,
      fingerprint,
      teamAId: args.teamAId,
      teamBId: args.teamBId,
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
      notes: args.notes.trim(),
      createdBy: user._id,
      createdAt: now,
    });
    for (const transfer of contractTransfers)
      await ctx.db.patch(transfer.contractId, {
        ownerId: transfer.toOwnerId,
        updatedAt: now,
      });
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
        move.to._id === args.teamAId ? franchiseA.ownerId : franchiseB.ownerId;
      if (
        move.player.ownerId !== ownerId ||
        move.player.gshlTeamId !== move.to._id
      )
        await ctx.db.patch(move.player._id, {
          ownerId,
          gshlTeamId: move.to._id,
          lineupPos: null,
          updatedAt: now,
        });
      const listings = await ctx.db
        .query("tradeBlockEntries")
        .withIndex("by_ownerId_playerId", (q) =>
          q
            .eq(
              "ownerId",
              move.from._id === args.teamAId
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
    if (plan.transferredPlayers.length)
      for (const [ownerId, teamId] of [
        [franchiseA.ownerId, args.teamAId],
        [franchiseB.ownerId, args.teamBId],
      ] as const)
        await rebuildTeamLineup(ctx, {
          policy: "signing",
          ownerId,
          teamId,
          updatedAt: now,
        });
    return id;
  },
});

export const issueFuturePicks = mutation({
  args: {
    activeSeasonId: v.id("seasons"),
    year: v.string(),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const current = await ctx.db.get(args.activeSeasonId);
    if (!current?.isActive || current.nhlOnly)
      throw Error("Choose the active GSHL season.");
    const seasons = await ctx.db.query("seasons").take(201);
    if (seasons.length > 200)
      throw Error("Season list exceeds supported scope.");
    const calendar = tradeCalendar(seasons);
    const now = Date.now(),
      today = getTorontoDate(new Date(now));
    const window = tradeDraftWindow(calendar, today, now);
    const target = [window.season, window.following].find(
      (s) => s?.startDate.slice(0, 4) === args.year,
    );
    if (!target)
      throw Error("Only the next two pending GSHL drafts can be issued.");
    if (!day(current.startDate) || !Number.isInteger(Number(current.year)))
      throw Error("Resolve the active season calendar before issuing picks.");
    const seasonYear = String(
      Number(current.year) +
        Number(args.year) -
        Number(day(current.startDate)?.slice(0, 4)),
    );
    const matches = seasons.filter(
      (s) =>
        !s.nhlOnly &&
        (day(s.startDate)?.slice(0, 4) === args.year ||
          String(s.year) === seasonYear),
    );
    if (matches.length > 1 || (matches.length && target.id !== matches[0]?._id))
      throw Error("Resolve the season calendar before issuing picks.");
    let seasonId = matches[0]?._id;
    const start = matches[0] ? day(matches[0].startDate) : args.startDate;
    if (
      !start ||
      start <= today ||
      day(start) !== start ||
      start.slice(0, 4) !== args.year
    )
      throw Error("Enter the future season start date.");
    if (!seasonId) {
      const end = args.endDate;
      if (
        !end ||
        day(end) !== end ||
        end <= start ||
        Number(end.slice(0, 4)) > Number(args.year) + 1
      )
        throw Error("Enter the end date for the new season.");
      if (seasons.some((s) => s.nhlOnly && String(s.year) === seasonYear))
        throw Error(
          "Configure the existing NHL reference season for GSHL use first.",
        );
      if (calendar.some((s) => s.startDate <= end && s.endDate >= start))
        throw Error("The season dates overlap another GSHL season.");
      seasonId = await ctx.db.insert("seasons", {
        year: seasonYear,
        name: args.year + "-" + end.slice(2, 4),
        categories: current.categories,
        rosterSpots: current.rosterSpots,
        startDate: Date.parse(start),
        endDate: Date.parse(end),
        isActive: false,
        usesLegacyTies: current.usesLegacyTies,
        createdAt: now,
        updatedAt: now,
      });
    }
    const targetId = seasonId;
    const [allClubs, teams, issued] = await Promise.all([
      ctx.db.query("franchises").take(65),
      ctx.db
        .query("teams")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", targetId))
        .take(65),
      ctx.db
        .query("draftPicks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", targetId))
        .take(1001),
    ]);
    if (allClubs.length > 64 || teams.length > 64 || issued.length > 1000)
      throw Error("The draft exceeds the supported league size.");
    if (
      issued.some(
        (p) =>
          p.onClockStartedAt != null ||
          p.onClockExpiresAt != null ||
          p.onClockEndedAt != null ||
          (!p.isSigning && p.playerId),
      )
    )
      throw Error("Draft selections have already started.");
    const clubs = allClubs.filter((f) => f.isActive);
    if (!clubs.length) throw Error("No active franchises found.");
    const teamIds = new Map(teams.map((t) => [t.franchiseId, t._id]));
    if (teamIds.size !== teams.length)
      throw Error("Resolve duplicate franchise teams before issuing picks.");
    for (const club of clubs) {
      if (!teamIds.has(club._id))
        teamIds.set(
          club._id,
          await ctx.db.insert("teams", {
            seasonId: targetId,
            franchiseId: club._id,
            confId: club.confId ?? null,
            yahooId: null,
            createdAt: now,
            updatedAt: now,
          }),
        );
    }
    const allTeams = Array.from(teamIds, ([franchiseId, id]) => ({
      id,
      franchiseId,
    }));
    const seasonTeamIds = new Set(teamIds.values());
    const known = new Set<string>();
    for (const p of issued) {
      const original = p.originalTeamId ?? p.gshlTeamId;
      if (
        !original ||
        !p.gshlTeamId ||
        !seasonTeamIds.has(original) ||
        !seasonTeamIds.has(p.gshlTeamId) ||
        (p.isTraded && !p.originalTeamId)
      )
        throw Error(
          "Resolve existing pick ownership before issuing the draft.",
        );
      const key = original + "/" + Number(p.round);
      if (
        known.has(key) ||
        !Number.isInteger(Number(p.round)) ||
        Number(p.round) < 1 ||
        Number(p.round) > 15
      )
        throw Error(
          "Resolve duplicate or invalid original round picks before issuance.",
        );
      known.add(key);
    }
    const contracts = (
      await Promise.all(
        clubs.map(async (f) => {
          const list = await ctx.db
            .query("contracts")
            .withIndex("by_ownerId", (q) => q.eq("ownerId", f.ownerId))
            .take(301);
          if (list.length > 300)
            throw Error("Contract inventory exceeds the supported scope.");
          return list
            .filter(
              (c) => playingTradeContract(c, today) && c.playerId && c.ownerId,
            )
            .map((c) => ({
              ownerId: String(c.ownerId),
              playerId: String(c.playerId),
              contractType: [c.contractType] as Contract["contractType"],
              expiryStatus: c.expiryStatus as Contract["expiryStatus"],
              startDate: day(c.startDate) ?? "",
              expiryDate: day(c.expiryDate) ?? "",
            }));
        }),
      )
    ).flat();
    const inventory = franchiseDraftInventory(
      start,
      clubs.map((f) => ({ id: f._id, ownerId: String(f.ownerId) })),
      allTeams,
      issued.map((p) => ({
        id: p._id,
        pick: String(p.pick ?? ""),
        round: String(p.round),
        gshlTeamId: String(p.gshlTeamId),
        originalTeamId: p.originalTeamId,
        playerId: p.playerId,
        isSigning: p.isSigning,
      })),
      contracts,
    );
    const reserved = new Set(
      inventory.filter((p) => p.isSigning).map((p) => p.playerId),
    );
    if (
      contracts.some(
        (c) =>
          c.startDate <= start &&
          c.expiryDate >= start &&
          !reserved.has(c.playerId),
      )
    )
      throw Error(
        "A franchise lacks enough picks to reserve its keeper contracts.",
      );
    const existing = new Map(issued.map((p) => [String(p._id), p]));
    let created = 0;
    for (const slot of inventory) {
      const prior = existing.get(slot.id);
      const playerId = slot.playerId as Id<"players"> | null;
      if (prior) {
        if (slot.isSigning && !prior.isSigning)
          await ctx.db.patch(prior._id, {
            isSigning: true,
            playerId,
            updatedAt: now,
          });
        continue;
      }
      const team = teamIds.get(slot.projectedFranchiseId as Id<"franchises">);
      if (!team) throw Error("The projected pick has no franchise team.");
      await ctx.db.insert("draftPicks", {
        seasonId: targetId,
        gshlTeamId: team,
        originalTeamId: team,
        round: Number(slot.round),
        pick: null,
        isTraded: false,
        isSigning: slot.isSigning,
        playerId,
        createdAt: now,
        updatedAt: now,
      });
      created++;
    }
    return { created };
  },
});
