import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { paginationOptsValidator } from "convex/server";
import { internal } from "./_generated/api";
import {
  internalMutation,
  mutation,
  query,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { requireOwnerOrCommissioner } from "./lib/auth";
import { scheduleAt } from "./lib/scheduling";
import { calculateOddsForGroup } from "./ufa";
import { loadUfaOddsData } from "./ufaOdds";
import { getPlayerNhlAbbreviation } from "../src/lib/utils/domain/player";
import { selectUfaOffer } from "../src/lib/utils/features/ufa";
import {
  buyoutTerms,
  transferableContractKind,
} from "../src/lib/utils/domain/contracts";
import { toUtcTimestamp, utcTimestampToDateKey } from "./lib/timestamps";
import { leagueDay } from "../src/lib/utils/core/league-day";
import { MatchupType } from "../src/lib/utils/domain/constants";
import type { PlayerPositionGroup, RosterPosition } from "../src/lib/types";
import {
  seedRoster,
  matchRoster,
  commitmentsFit,
  rosterLimit,
  planMove,
  reserveLimit,
  sameStarterGroup,
  waiverLimit,
} from "../src/lib/utils/features/best-ball-roster";

type PlayerId = Id<"players">;
type TeamId = Id<"teams">;
type State = Awaited<ReturnType<typeof load>>;
type Choice = Pick<Doc<"waiverBids">, "playerId" | "tier" | "dropId">;
const candidate = (p: Doc<"players">) => ({
  id: p._id,
  nhlPos: (p.nhlPos ?? []) as RosterPosition[],
});

async function period(ctx: QueryCtx, team: Doc<"teams">, day: string) {
  const weeks = await ctx.db
    .query("weeks")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", team.seasonId))
    .take(64);
  const week = weeks.find((w) => {
    const start = utcTimestampToDateKey(w.startDate),
      end = utcTimestampToDateKey(w.endDate);
    return start && end && start <= day && day <= end;
  });
  if (!week) return null;
  const matchups = await ctx.db
    .query("matchups")
    .withIndex("by_seasonId_weekId", (q) =>
      q.eq("seasonId", team.seasonId).eq("weekId", week._id),
    )
    .take(32);
  return matchups.some(
    (m) =>
      m.gameType !== MatchupType.LOSERS_TOURNAMENT &&
      (m.homeTeamId === team._id || m.awayTeamId === team._id),
  )
    ? week
    : null;
}

function initialMain(owned: Doc<"players">[]) {
  const ranked = owned.map((player) => ({
    ...candidate(player),
    overallRating: Number(player.overallRating) || 0,
  }));
  return seedRoster(ranked).main.flatMap((slot) =>
    slot.player ? [slot.player.id] : [],
  );
}

async function load(ctx: QueryCtx, teamId: TeamId, day: string) {
  const team = await ctx.db.get(teamId);
  if (!team) throw new ConvexError("Team unavailable.");
  const [season, franchise, saved] = await Promise.all([
    ctx.db.get(team.seasonId),
    ctx.db.get(team.franchiseId),
    ctx.db
      .query("bestBallRosters")
      .withIndex("by_team", (q) => q.eq("teamId", teamId))
      .unique(),
  ]);
  if (!season || !franchise) throw new ConvexError("Team unavailable.");
  const week =
    season.isActive && !season.nhlOnly && franchise.isActive
      ? await period(ctx, team, day)
      : null;
  const owned = await ctx.db
    .query("players")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", franchise.ownerId))
    .take(rosterLimit + 1);
  const entries = week
    ? await ctx.db
        .query("bestBallTransactions")
        .withIndex("by_team_week", (q) =>
          q.eq("teamId", teamId).eq("weekId", week._id),
        )
        .collect()
    : [];
  const pending = await ctx.db
    .query("waiverBids")
    .withIndex("by_team_status", (q) =>
      q.eq("teamId", teamId).eq("status", "pending"),
    )
    .take(8);
  const main = saved
    ? saved.main.filter((id) => owned.some((p) => p._id === id))
    : initialMain(owned);
  const reserves = owned.filter((p) => !main.includes(p._id)).map((p) => p._id);
  const moves = entries.reduce(
    (sum, e) =>
      sum + (e.change.kind === "exchange" ? e.change.promote.length : 0),
    0,
  );
  const adds = entries.filter((e) => e.change.kind === "waiver").length;
  return {
    team,
    seasonYear: Number(season.year),
    teamId,
    ownerId: franchise.ownerId,
    owned,
    saved,
    week,
    main,
    reserves,
    moves,
    adds,
    pending,
    revision: saved?.revision ?? 0,
  };
}

export const roster = query({
  args: { teamId: v.id("teams"), day: v.string() },
  handler: async (ctx, { teamId, day }) => {
    const { main, reserves, week, moves, adds, revision, pending, ownerId } =
      await load(ctx, teamId, day);
    const identity = await ctx.auth.getUserIdentity();
    const user = identity
      ? await ctx.db.get(identity.subject as Id<"authUsers">)
      : null;
    const canEdit = Boolean(
      week &&
        user?.status === "active" &&
        user.ownerId === ownerId &&
        (user.role === "owner" || user.role === "commissioner"),
    );
    const bids = canEdit
      ? await Promise.all(
          pending.map(async (b) => {
            const window = await ctx.db.get(b.windowId);
            const player = await ctx.db.get(b.playerId);
            return {
              playerId: b.playerId,
              name: player?.fullName,
              tier: b.tier,
              positions: player?.nhlPos ?? [],
              dropId: b.dropId,
              deadline: window?.deadline,
              probability: window?.odds.find((o) => o.teamId === teamId)
                ?.probability,
            };
          }),
        )
      : [];
    return {
      main,
      reserves,
      weekId: week?._id ?? null,
      weekNum: week?.weekNum ?? null,
      moves,
      adds,
      revision,
      canEdit,
      bids,
      reserved: canEdit
        ? pending.filter((b) => b.weekId === week?._id).length
        : 0,
    };
  },
});

const expected = {
  teamId: v.id("teams"),
  weekId: v.id("weeks"),
  revision: v.number(),
  main: v.array(v.id("players")),
};
async function checked(
  ctx: MutationCtx,
  args: {
    teamId: TeamId;
    weekId: Id<"weeks">;
    revision: number;
    main: PlayerId[];
  },
  ownerId: Id<"owners"> | null | undefined,
  action: "exchange" | "drop" | "claim",
) {
  const state = await load(ctx, args.teamId, leagueDay());
  if (!ownerId || ownerId !== state.ownerId)
    throw new ConvexError("Only the team owner can manage this roster.");
  if (
    state.week?._id !== args.weekId ||
    state.revision !== args.revision ||
    state.main.length !== args.main.length ||
    !state.main.every((id) => args.main.includes(id))
  )
    throw new ConvexError(
      "The roster or matchup changed. Review the current lineup.",
    );
  if (
    action !== "drop" &&
    (state.owned.length > rosterLimit || state.reserves.length > reserveLimit)
  )
    throw new ConvexError("Resolve roster capacity before making moves.");
  return state;
}

async function saveRoster(
  ctx: MutationCtx,
  state: State,
  main: PlayerId[],
  reserves: PlayerId[],
) {
  const values = {
    teamId: state.teamId,
    main,
    reserves,
    revision: state.revision + 1,
    updatedAt: Date.now(),
  };
  if (state.saved) await ctx.db.patch(state.saved._id, values);
  else await ctx.db.insert("bestBallRosters", values);
}

async function commit(
  ctx: MutationCtx,
  state: State,
  actorId: Id<"authUsers">,
  main: PlayerId[],
  reserves: PlayerId[],
  change: Doc<"bestBallTransactions">["change"],
) {
  await saveRoster(ctx, state, main, reserves);
  await ctx.db.insert("bestBallTransactions", {
    teamId: state.teamId,
    weekId: state.week!._id,
    actorId,
    createdAt: Date.now(),
    change,
  });
}

export const exchange = mutation({
  args: {
    ...expected,
    promote: v.array(v.id("players")),
    demote: v.array(v.id("players")),
  },
  handler: async (ctx, args) => {
    const user = await requireOwnerOrCommissioner(ctx);
    const state = await checked(ctx, args, user.ownerId, "exchange");
    const { promote, demote } = args;
    const next = planMove(
      state.owned.map(candidate),
      state.main,
      state.moves,
      promote,
      demote,
    );
    if (!next)
      throw new ConvexError(
        "This exchange exceeds the matchup allowance or does not fit the roster.",
      );
    const main = state.owned
      .filter((p) => next.includes(p._id))
      .map((p) => p._id);
    const reserves = state.owned
      .filter((p) => !next.includes(p._id))
      .map((p) => p._id);
    if (!(await pendingBidsFit(ctx, { ...state, main, reserves })))
      throw new ConvexError(
        "This exchange conflicts with a pending waiver bid.",
      );
    await commit(ctx, state, user._id, main, reserves, {
      kind: "exchange",
      promote,
      demote,
    });
  },
});

function applyChoice(state: State, player: Doc<"players">, choice: Choice) {
  const { tier, dropId } = choice;
  const target = tier === "main" ? state.main : state.reserves;
  if (
    player.ownerId ||
    player.gshlTeamId ||
    (dropId && !target.includes(dropId)) ||
    (tier === "main" &&
      dropId &&
      !sameStarterGroup(
        state.owned.find((p) => p._id === dropId)?.nhlPos ?? [],
        player.nhlPos ?? [],
      ))
  )
    return null;
  const replaced = [...target.filter((id) => id !== dropId), player._id];
  const main = tier === "main" ? replaced : state.main;
  const reserves = tier === "reserve" ? replaced : state.reserves;
  const owned = [...state.owned.filter((p) => p._id !== dropId), player];
  if (
    reserves.length > reserveLimit ||
    owned.length > rosterLimit ||
    matchRoster(owned.filter((p) => main.includes(p._id)).map(candidate))
      .reserves.length
  )
    return null;
  return { ...state, owned, main, reserves };
}

async function pendingBidsFit(ctx: QueryCtx, state: State) {
  const bids = await Promise.all(
    state.pending.map(async (bid) => ({
      bid,
      player: await ctx.db.get(bid.playerId),
    })),
  );
  return commitmentsFit(state, bids, (current, { bid, player }) =>
    player ? applyChoice(current, player, bid) : null,
  );
}

function openWindow(ctx: QueryCtx, playerId: PlayerId) {
  return ctx.db
    .query("waiverWindows")
    .withIndex("by_player_open", (q) =>
      q.eq("playerId", playerId).eq("open", true),
    )
    .unique();
}

const waiverFilters = {
  search: v.string(),
  group: v.optional(v.union(v.literal("F"), v.literal("D"), v.literal("G"))),
};

function waiverPool(
  ctx: QueryCtx,
  { search: raw, group }: { search: string; group?: PlayerPositionGroup },
) {
  const search = raw.trim();
  if (search.length > 100) throw new ConvexError("Search is too long.");
  const players = ctx.db.query("players");

  const source = search
    ? players.withSearchIndex("waiver_names", (q) => {
        const active = q.search("fullName", search).eq("isActive", true);
        return group ? active.eq("posGroup", group) : active;
      })
    : group
      ? players
          .withIndex("by_posGroup_isActive_overallRating", (q) =>
            q.eq("posGroup", group).eq("isActive", true),
          )
          .order("desc")
      : players
          .withIndex("by_isActive_overallRating", (q) => q.eq("isActive", true))
          .order("desc");
  return source
    .filter((q) =>
      q.or(q.eq(q.field("ownerId"), null), q.eq(q.field("ownerId"), undefined)),
    )
    .filter((q) =>
      q.or(
        q.eq(q.field("gshlTeamId"), null),
        q.eq(q.field("gshlTeamId"), undefined),
      ),
    );
}

async function waiverCard(ctx: QueryCtx, p: Doc<"players">) {
  const window = await openWindow(ctx, p._id);
  return {
    id: p._id,
    name: p.fullName,
    nhlApiId: p.nhlApiId,
    positions: p.nhlPos ?? [],
    team: p.nhlTeam ?? [],
    overallRating: typeof p.overallRating === "number" ? p.overallRating : null,
    overallRk: typeof p.overallRk === "number" ? p.overallRk : null,
    windowId: window?._id ?? null,
    deadline: window?.deadline ?? null,
  };
}

export const available = query({
  args: { ...waiverFilters, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    await requireOwnerOrCommissioner(ctx);
    const page = await waiverPool(ctx, args).paginate({
      ...args.paginationOpts,
      numItems: Math.min(25, args.paginationOpts.numItems),
    });
    return {
      ...page,
      page: await Promise.all(page.page.map((p) => waiverCard(ctx, p))),
    };
  },
});

// Keep the schedule-dependent order separate so loading more cards never rescans the pool.
export const activeWaiverOrder = query({
  args: { ...waiverFilters, remaining: v.record(v.string(), v.number()) },
  handler: async (ctx, args) => {
    await requireOwnerOrCommissioner(ctx);
    if (!Object.values(args.remaining).some((count) => count > 0)) return [];
    const players = await waiverPool(ctx, args).take(2000);
    return players
      .map((p) => ({
        id: p._id,
        games: args.remaining[getPlayerNhlAbbreviation(p.nhlTeam) ?? ""] ?? 0,
        rating:
          typeof p.overallRating === "number" ? p.overallRating : -Infinity,
      }))
      .filter((p) => p.games > 0)
      .sort((a, b) => b.games - a.games || b.rating - a.rating)
      .map((p) => p.id);
  },
});

export const waiverCards = query({
  args: { ids: v.array(v.id("players")) },
  handler: async (ctx, { ids }) => {
    await requireOwnerOrCommissioner(ctx);
    if (ids.length > 15) throw new ConvexError("Choose up to 15 players.");
    const cards = await Promise.all(
      ids.map(async (id) => {
        const player = await ctx.db.get(id);
        if (!player?.isActive || player.ownerId || player.gshlTeamId)
          return null;
        return waiverCard(ctx, player);
      }),
    );
    return cards.filter((card) => card !== null);
  },
});

// A conditional drop is validated at submission and again before the draw.
async function planBuyout(ctx: QueryCtx, state: State, id?: PlayerId) {
  if (!id) return null;
  const contracts = await ctx.db
    .query("contracts")
    .withIndex("by_playerId", (q) => q.eq("playerId", id))
    .collect();
  const today = leagueDay();
  const playing = contracts.filter((c) => {
    if (!transferableContractKind(c)) return false;
    const signed = utcTimestampToDateKey(c.signingDate ?? c.startDate);
    const expiry = utcTimestampToDateKey(c.expiryDate);
    return (!signed || signed <= today) && (!expiry || expiry >= today);
  });
  const contract = playing[0];
  if (!contract) return null;
  const expiry = utcTimestampToDateKey(contract.expiryDate);
  if (
    playing.length !== 1 ||
    contract.ownerId !== state.ownerId ||
    !expiry ||
    !utcTimestampToDateKey(contract.signingDate ?? contract.startDate)
  )
    return false as const;
  const following =
    Number(expiry.slice(0, 4)) <= state.seasonYear
      ? await ctx.db
          .query("seasons")
          .withIndex("by_year", (q) =>
            q.eq("year", String(state.seasonYear + 1)),
          )
          .take(3)
      : [];
  const seasons = following.filter((season) => !season.nhlOnly);
  if (seasons.length > 1) return false as const;
  const terms = buyoutTerms(
    contract.contractSalary,
    expiry,
    utcTimestampToDateKey(contract.capHitEndDate ?? contract.expiryDate),
    state.seasonYear,
    utcTimestampToDateKey(seasons[0]?.endDate),
    today,
  );
  if (!terms) return false as const;
  return {
    id: contract._id,
    patch: {
      ...terms,
      expiryDate: toUtcTimestamp(terms.expiryDate),
      capHitEndDate: toUtcTimestamp(terms.capHitEndDate),
    },
  };
}

type Buyout = Exclude<Awaited<ReturnType<typeof planBuyout>>, false>;

async function checkedBuyout(ctx: QueryCtx, state: State, id?: PlayerId) {
  const plan = await planBuyout(ctx, state, id);
  if (plan === false)
    throw new ConvexError(
      "The commissioner must verify this contract and its cap dates before the drop.",
    );
  return plan;
}

async function release(
  ctx: MutationCtx,
  state: State,
  id: PlayerId,
  buyout: Buyout,
) {
  const now = Date.now();
  if (buyout)
    await ctx.db.patch(buyout.id, { ...buyout.patch, updatedAt: now });
  const deadline = now + 48 * 60 * 60 * 1000;
  await ctx.db.patch(id, {
    ownerId: null,
    gshlTeamId: null,
    lineupPos: null,
    updatedAt: now,
  });
  const windowId = await ctx.db.insert("waiverWindows", {
    playerId: id,
    droppedBy: state.teamId,
    openedAt: now,
    deadline,
    open: true,
    odds: [],
  });
  await scheduleAt(ctx, deadline, internal.bestBall.resolve, { windowId });
}

export const drop = mutation({
  args: { ...expected, playerId: v.id("players") },
  handler: async (ctx, args) => {
    const user = await requireOwnerOrCommissioner(ctx);
    const state = await checked(ctx, args, user.ownerId, "drop");
    const id = args.playerId;
    if (!state.owned.some((p) => p._id === id))
      throw new ConvexError("Only your own players can be dropped.");
    if (state.pending.some((b) => b.dropId === id))
      throw new ConvexError("This player is committed to a pending bid.");
    await release(ctx, state, id, await checkedBuyout(ctx, state, id));
    await commit(
      ctx,
      state,
      user._id,
      state.main.filter((p) => p !== id),
      state.reserves.filter((p) => p !== id),
      { kind: "drop", playerId: id },
    );
  },
});

export const openWaivers = query({
  args: {},
  handler: async (ctx) => {
    await requireOwnerOrCommissioner(ctx);
    const windows = await ctx.db
      .query("waiverWindows")
      .withIndex("by_open_deadline", (q) => q.eq("open", true))
      .take(64);
    const entries = await Promise.all(
      windows.map(async (w) => {
        const player = await ctx.db.get(w.playerId);
        if (!player?.isActive || player.ownerId || player.gshlTeamId)
          return null;
        return {
          id: w.playerId,
          name: player.fullName,
          positions: player.nhlPos ?? [],
          team: player.nhlTeam ?? [],
          deadline: w.deadline,
          windowId: w._id,
        };
      }),
    );
    return entries.filter((entry) => entry !== null);
  },
});

async function award(
  ctx: MutationCtx,
  state: State,
  next: State,
  choice: Choice,
  actorId: Id<"authUsers">,
  buyout: Buyout,
) {
  const { playerId, dropId, tier } = choice;
  if (dropId) await release(ctx, state, dropId, buyout);
  await ctx.db.patch(playerId, {
    ownerId: state.ownerId,
    gshlTeamId: state.teamId,
    lineupPos: null,
    updatedAt: Date.now(),
  });
  await commit(ctx, state, actorId, next.main, next.reserves, {
    kind: "waiver",
    playerId,
    dropId,
    tier,
  });
}

async function oddsFor(
  ctx: QueryCtx,
  window: Doc<"waiverWindows">,
  bids: Doc<"waiverBids">[],
) {
  if (bids.length <= 1)
    return bids.map((b) => ({ teamId: b.teamId, probability: 1 }));
  const teams = await Promise.all(bids.map((b) => ctx.db.get(b.teamId)));
  const group = {
    _id: window._id,
    playerId: window.playerId,
    seasonId: teams[0]!.seasonId,
  };
  // No contract is issued. Identical term inputs cancel in the UFA softmax.
  const offers = bids.map((b, i) => ({
    ...b,
    groupId: window._id,
    franchiseId: teams[i]!.franchiseId,
    contractLength: 1,
  }));
  const data = await loadUfaOddsData(ctx.db, [group], offers);
  const { odds } = await calculateOddsForGroup(group, offers, data);
  return odds.map((o) => ({
    teamId: bids.find((b) => b._id === o.offerId)!.teamId,
    probability: o.probability,
  }));
}

const bidsFor = (ctx: QueryCtx, windowId: Id<"waiverWindows">) =>
  ctx.db
    .query("waiverBids")
    .withIndex("by_window", (q) => q.eq("windowId", windowId))
    .take(20);

export const claim = mutation({
  args: {
    ...expected,
    playerId: v.id("players"),
    tier: v.union(v.literal("main"), v.literal("reserve")),
    dropId: v.optional(v.id("players")),
    windowId: v.union(v.id("waiverWindows"), v.null()),
  },
  handler: async (ctx, args) => {
    const user = await requireOwnerOrCommissioner(ctx);
    const state = await checked(ctx, args, user.ownerId, "claim");
    const player = await ctx.db.get(args.playerId);
    if (!player?.isActive)
      throw new ConvexError("This player is no longer active in the NHL.");
    const window = await openWindow(ctx, args.playerId);
    if (
      (window?._id ?? null) !== args.windowId ||
      (window && Date.now() >= window.deadline)
    )
      throw new ConvexError("Availability changed. Refresh the waiver list.");
    const week = window
      ? await period(ctx, state.team, leagueDay(window.deadline))
      : state.week;
    if (!week) throw new ConvexError("No scheduled matchup for this award.");
    const reserved = state.pending.filter((b) => b.weekId === week._id).length;
    const used = week._id === state.week?._id ? state.adds : 0;
    if (used + reserved >= waiverLimit)
      throw new ConvexError("Both adds for this matchup are used or reserved.");
    if (state.pending.some((b) => b.playerId === args.playerId))
      throw new ConvexError("You already bid for this player.");
    const next = applyChoice(state, player, args);
    if (!next || !(await pendingBidsFit(ctx, next)))
      throw new ConvexError(
        "Choose an available player and a legal opening or replacement in that tier.",
      );
    const buyout = await checkedBuyout(ctx, state, args.dropId);
    if (!window) return award(ctx, state, next, args, user._id, buyout);
    if (window.droppedBy === state.teamId)
      throw new ConvexError("You cannot bid on your own drop.");
    const { teamId, playerId, tier, dropId } = args;
    await ctx.db.insert("waiverBids", {
      windowId: window._id,
      teamId,
      ownerId: state.ownerId,
      actorId: user._id,
      weekId: week._id,
      playerId,
      tier,
      dropId,
      status: "pending",
      submittedAt: Date.now(),
    });
    const bids = await bidsFor(ctx, window._id);
    await ctx.db.patch(window._id, { odds: await oddsFor(ctx, window, bids) });
    // Freeze the opening tiers as soon as a bid commits a slot.
    await saveRoster(ctx, state, state.main, state.reserves);
  },
});

export const resolve = internalMutation({
  args: { windowId: v.id("waiverWindows") },
  handler: async (ctx, { windowId }) => {
    const window = await ctx.db.get(windowId);
    if (!window?.open || Date.now() < window.deadline) return;
    const player = await ctx.db.get(window.playerId);
    const bids = await bidsFor(ctx, windowId);
    const awardDay = leagueDay(window.deadline);
    const valid = [];
    for (const bid of bids) {
      const state = await load(ctx, bid.teamId, awardDay);
      const next = player?.isActive && applyChoice(state, player, bid);
      const buyout = await planBuyout(ctx, state, bid.dropId);
      if (
        !next ||
        buyout === false ||
        state.week?._id !== bid.weekId ||
        state.ownerId !== bid.ownerId ||
        state.adds >= waiverLimit ||
        !(await pendingBidsFit(ctx, {
          ...next,
          pending: state.pending.filter((b) => b._id !== bid._id),
        }))
      ) {
        await ctx.db.patch(bid._id, { status: "invalid" });
        continue;
      }
      valid.push({ state, next, bid, buyout });
    }
    const odds =
      valid.length === bids.length
        ? window.odds
        : await oddsFor(
            ctx,
            window,
            valid.map((x) => x.bid),
          );
    const roll = Math.random();
    const winningId = selectUfaOffer(
      odds.map((o) => ({ id: o.teamId, probability: o.probability })),
      roll,
    );
    const winner = valid.find((x) => x.bid.teamId === winningId);
    if (winner)
      await award(
        ctx,
        winner.state,
        winner.next,
        winner.bid,
        winner.bid.actorId,
        winner.buyout,
      );
    for (const entry of valid)
      await ctx.db.patch(entry.bid._id, {
        status: entry === winner ? "won" : "lost",
      });
    await ctx.db.patch(windowId, {
      open: false,
      odds,
      roll,
      winner: winner?.bid.teamId,
    });
  },
});
