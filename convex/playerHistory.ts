import { v } from "convex/values";
import { internalMutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type {
  PlayerHistorySummary,
  PlayerHistoryActivity,
} from "../src/lib/types/player-history";
import { gshlPerformanceRating } from "../src/lib/utils/domain/gshl-performance-rating";
import { utcTimestampToDateKey } from "./lib/timestamps";
import { playerRosterEvents } from "./lib/playerHistoryProjection";

const STAT_KEYS = [
  "days",
  "GP",
  "GS",
  "G",
  "A",
  "P",
  "PM",
  "PIM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "TOI",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
] as const;

const BUCKETS = 16;
function bucketFor(id: string) {
  let bucket = 0;
  for (const ch of id) bucket = (bucket * 31 + ch.charCodeAt(0)) % BUCKETS;
  return bucket;
}

async function projectMoves(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  playerId: Id<"players">,
  matches: Doc<"yahooTransactions">[],
) {
  // A trade can include several players and picks for the same team.
  const moves = matches.map(
    ({ transactionId, kind, date, timeShown, description, assets }) => ({
      transactionId,
      kind,
      date,
      timeShown,
      description,
      teams: new Map(
        assets
          .filter((asset) => kind === "trade" || asset.playerId === playerId)
          .map((asset) => [asset.teamId, asset.teamName]),
      ),
    }),
  );
  const teamIds = new Set(moves.flatMap((move) => [...move.teams.keys()]));
  const logos = new Map(
    await Promise.all(
      [...teamIds].map(async (id) => {
        const team = await ctx.db.get(id);
        const franchise =
          team?.seasonId === seasonId
            ? await ctx.db.get(team.franchiseId)
            : null;
        return [id, franchise?.logoUrl ?? null] as const;
      }),
    ),
  );
  return moves.map(({ teams, ...move }) => ({
    ...move,
    teams: [...teams].map(([id, name]) => ({
      id,
      name,
      logoUrl: logos.get(id) ?? null,
    })),
  }));
}

// One compact inverted index per season split into small buckets. Store source
// IDs so amended descriptions and dates always come from the transaction.
export const publishTransactions = internalMutation({
  args: { seasonId: v.id("seasons"), preview: v.boolean() },
  handler: async (ctx, { seasonId, preview }) => {
    const rows = await ctx.db
      .query("yahooTransactions")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .order("desc")
      .take(5001);
    if (rows.length === 5001)
      throw Error("Transaction index exceeds season limit");
    const latest = rows[0]?._id;
    const groups = Array.from(
      { length: BUCKETS },
      () => new Map<Id<"players">, Id<"yahooTransactions">[]>(),
    );
    let links = 0;
    for (const row of rows) {
      for (const playerId of new Set(
        row.assets.map((asset) => asset.playerId),
      )) {
        if (!playerId) continue;
        const bucket = groups[bucketFor(playerId)]!;
        const ids = bucket.get(playerId) ?? [];
        ids.push(row._id);
        bucket.set(playerId, ids);
        links++;
      }
    }
    let changes = 0;
    if (latest)
      await Promise.all(
        groups.map(async (group, bucket) => {
          const players = [...group].map(([playerId, ids]) => ({
            playerId,
            ids,
          }));
          const saved = await ctx.db
            .query("transactionLookups")
            .withIndex("by_season_bucket", (q) =>
              q.eq("seasonId", seasonId).eq("bucket", bucket),
            )
            .unique();
          if (
            saved?.latest === latest &&
            saved.players.length === players.length &&
            saved.players.every(
              (row, i) =>
                row.playerId === players[i]?.playerId &&
                row.ids.join() === players[i]?.ids.join(),
            )
          )
            return;
          changes++;
          if (preview) return;
          if (saved) await ctx.db.patch(saved._id, { players, latest });
          else
            await ctx.db.insert("transactionLookups", {
              seasonId,
              bucket,
              players,
              latest,
            });
        }),
      );
    return {
      transactions: rows.length,
      links,
      players: groups.reduce((n, g) => n + g.size, 0),
      changes,
    };
  },
});

export const indexedTransactions = query({
  args: { seasonId: v.id("seasons"), playerId: v.id("players") },
  handler: async (ctx, { seasonId, playerId }) => {
    const newest = await ctx.db
      .query("yahooTransactions")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .order("desc")
      .first();
    if (!newest) return [];
    const saved = await ctx.db
      .query("transactionLookups")
      .withIndex("by_season_bucket", (q) =>
        q.eq("seasonId", seasonId).eq("bucket", bucketFor(playerId)),
      )
      .unique();
    // A new import must never look like an empty transaction history.
    if (saved?.latest !== newest._id) return null;
    const ids =
      saved.players.find((row) => row.playerId === playerId)?.ids ?? [];
    if (ids.length > 200) return null;
    const moves = await Promise.all(ids.map((id) => ctx.db.get(id)));
    const matches = moves
      .flatMap((move) =>
        move?.seasonId === seasonId &&
        move.assets.some((asset) => asset.playerId === playerId)
          ? [move]
          : [],
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    return projectMoves(ctx, seasonId, playerId, matches);
  },
});

export const transactions = query({
  args: {
    playerId: v.id("players"),
    seasonId: v.id("seasons"),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { playerId, seasonId, cursor }) => {
    const batch = await ctx.db
      .query("yahooTransactions")
      .withIndex("by_seasonId_date", (q) => q.eq("seasonId", seasonId))
      .order("desc")
      .paginate({ cursor, numItems: 200 });
    const matches = batch.page.filter((move) =>
      move.assets.some((asset) => asset.playerId === playerId),
    );
    return {
      cursor: batch.isDone ? null : batch.continueCursor,
      moves: await projectMoves(ctx, seasonId, playerId, matches),
    };
  },
});

/** Compact career records only; never reads career daily snapshots or league-wide collections. */
export const summary = query({
  args: { playerId: v.id("players") },
  handler: async (ctx, { playerId }): Promise<PlayerHistorySummary> => {
    const [splits, totals, picks, contracts] = await Promise.all([
      ctx.db
        .query("playerSplitStatLines")
        .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
        .take(601),
      ctx.db
        .query("playerTotalStatLines")
        .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
        .take(101),
      ctx.db
        .query("draftPicks")
        .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
        .take(101),
      ctx.db
        .query("contracts")
        .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
        .take(101),
    ]);
    const seasonIds = [
      ...new Set([
        ...splits.map((r) => r.seasonId),
        ...totals.map((r) => r.seasonId),
        ...picks.map((r) => r.seasonId),
        ...contracts.map((r) => r.seasonId),
      ]),
    ];
    const teamIds = [
      ...new Set([
        ...splits.map((r) => r.gshlTeamId),
        ...picks.flatMap((r) => (r.gshlTeamId ? [r.gshlTeamId] : [])),
      ]),
    ];
    const [seasonRows, teamRows] = await Promise.all([
      Promise.all(seasonIds.map((id) => ctx.db.get(id))),
      Promise.all(teamIds.map((id) => ctx.db.get(id))),
    ]);
    const seasonsById = new Map(
      seasonRows.flatMap((s) => (s ? [[s._id, s] as const] : [])),
    );
    const franchises = await Promise.all(
      [...new Set(teamRows.flatMap((r) => (r ? [r.franchiseId] : [])))].map(
        (id) => ctx.db.get(id),
      ),
    );
    const teams = teamRows.flatMap((team) =>
      team
        ? [
            {
              id: team._id,
              franchiseId: team.franchiseId,
              seasonId: team.seasonId,
              name:
                franchises.find((f) => f?._id === team.franchiseId)?.name ??
                "Unknown team",
              logoUrl:
                franchises.find((f) => f?._id === team.franchiseId)?.logoUrl ??
                null,
            },
          ]
        : [],
    );
    return {
      teams,
      seasons: seasonRows
        .flatMap((s) =>
          s ? [{ id: s._id, name: s.name, year: Number(s.year) }] : [],
        )
        .sort((a, b) => b.year - a.year),
      totals: totals.slice(0, 100).map((row) => ({
        id: row._id,
        seasonId: row.seasonId,
        phase: row.seasonType,
        stats: {
          ...Object.fromEntries(
            STAT_KEYS.map((key) => [key, row[key] ?? null]),
          ),
          Rating: gshlPerformanceRating(
            row,
            "playerTotalStatLines",
            seasonsById.get(row.seasonId),
          ),
        },
      })),
      splits: splits.slice(0, 600).map((row) => ({
        id: row._id,
        seasonId: row.seasonId,
        teamId: row.gshlTeamId,
        lastRosterDate: row.lastRosterDate ?? null,
        phase: row.seasonType,
        stats: {
          ...Object.fromEntries(
            STAT_KEYS.map((key) => [key, row[key] ?? null]),
          ),
          Rating: gshlPerformanceRating(
            row,
            "playerSplitStatLines",
            seasonsById.get(row.seasonId),
          ),
        },
      })),
      events: [
        ...picks.slice(0, 100).map((pick) => ({
          id: `draft:${pick._id}`,
          seasonId: pick.seasonId,
          date: utcTimestampToDateKey(pick.onClockEndedAt),
          type: "draft" as const,
          teamId: pick.gshlTeamId ?? null,
          detail: `${pick.isSigning ? "Retained at draft" : "Drafted"} · round ${pick.round}, pick ${pick.pick ?? "—"}`,
        })),
        ...contracts.slice(0, 100).map((contract) => {
          const years = Number(contract.contractLength);
          return {
            id: `contract:${contract._id}`,
            seasonId: contract.seasonId,
            date: utcTimestampToDateKey(contract.signingDate),
            type: "signing" as const,
            // Trades update ownerId. Without a durable signing-owner record,
            // the current owner must never be presented as the signing team.
            teamId: null,
            detail: [
              years > 0 ? `${years}-year contract` : "Contract signed",
              contract.signingStatus,
            ]
              .filter(Boolean)
              .join(" · "),
          };
        }),
      ],
      truncated:
        splits.length > 600 ||
        totals.length > 100 ||
        picks.length > 100 ||
        contracts.length > 100,
    };
  },
});

/** Expensive detail is opt-in and bounded to one player's selected season. */
export const activity = query({
  args: { playerId: v.id("players"), seasonId: v.id("seasons") },
  handler: async (
    ctx,
    { playerId, seasonId },
  ): Promise<PlayerHistoryActivity> => {
    const [days, weeks, trades] = await Promise.all([
      ctx.db
        .query("playerDayStatLines")
        .withIndex("by_seasonId_playerId_date", (q) =>
          q.eq("seasonId", seasonId).eq("playerId", playerId),
        )
        .take(801),
      ctx.db
        .query("weeks")
        .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
        .take(61),
      ctx.db
        .query("trades")
        .withIndex("by_seasonId_effectiveDate", (q) =>
          q.eq("seasonId", seasonId),
        )
        .order("desc")
        .take(201),
    ]);
    const ordered = days
      .slice(0, 800)
      .flatMap((row) =>
        typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
          ? [{ ...row, date: row.date }]
          : [],
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    const { events, departures } = playerRosterEvents(ordered, seasonId);
    const verifiedDrops = await Promise.all(
      departures
        .filter(
          (d) => days.length <= 800 || d.date <= (ordered.at(-1)?.date ?? ""),
        )
        .slice(0, 60)
        .map(async ({ teamId, date }) => {
          const week = weeks.find(
            (w) =>
              (utcTimestampToDateKey(w.startDate) ?? "") <= date &&
              (utcTimestampToDateKey(w.endDate) ?? "") >= date,
          );
          if (!week) return null;
          const snapshot = await ctx.db
            .query("teamDayStatLines")
            .withIndex("by_seasonId_gshlTeamId_weekId_date", (q) =>
              q
                .eq("seasonId", seasonId)
                .eq("gshlTeamId", teamId as Id<"teams">)
                .eq("weekId", week._id)
                .eq("date", date),
            )
            .first();
          return snapshot
            ? {
                id: `drop:${teamId}:${date}`,
                seasonId,
                date,
                type: "drop" as const,
                teamId,
                detail: "Left roster (inferred from daily snapshots)",
                inferred: true,
              }
            : null;
        }),
    );
    const transfers = trades.slice(0, 200).flatMap((trade) =>
      trade.players
        .filter((p) => p.playerId === playerId)
        .map((p) => ({
          id: `trade:${trade._id}`,
          seasonId,
          date: trade.effectiveDate,
          type: "trade" as const,
          teamId: p.toTeamId,
          fromTeamId: p.fromTeamId,
          teamName:
            p.toTeamId === trade.teamAId ? trade.teamAName : trade.teamBName,
          teamLogoUrl:
            p.toTeamId === trade.teamAId
              ? trade.teamALogoUrl
              : trade.teamBLogoUrl,
          fromTeamName:
            p.fromTeamId === trade.teamAId ? trade.teamAName : trade.teamBName,
          fromTeamLogoUrl:
            p.fromTeamId === trade.teamAId
              ? trade.teamALogoUrl
              : trade.teamBLogoUrl,
          detail: `Traded from ${p.fromTeamId === trade.teamAId ? trade.teamAName : trade.teamBName} to ${p.toTeamId === trade.teamAId ? trade.teamAName : trade.teamBName}`,
        })),
    );
    const transferDates = new Set(transfers.map((t) => t.date));
    return {
      events: [
        ...events.filter((e) => !transferDates.has(e.date ?? "")),
        ...verifiedDrops.flatMap((e) =>
          e && !transferDates.has(e.date) ? [e] : [],
        ),
        ...transfers,
      ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      rosterDays: new Set(ordered.map((d) => d.date)).size,
      firstDate: ordered[0]?.date ?? null,
      lastDate: ordered.at(-1)?.date ?? null,
      truncated:
        days.length > 800 ||
        weeks.length > 60 ||
        trades.length > 200 ||
        departures.length > 60,
    };
  },
});
