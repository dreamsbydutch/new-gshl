import { previousDay } from "../src/lib/utils/features/roster-tenure";
import {
  lineupDayFields,
  lineupDayRevision,
  daySourceRevision,
  lineupFlag,
} from "../src/lib/utils/domain/lineup";
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
import { checkMatchupPreview } from "./lib/matchupRating";
import type { Doc } from "./_generated/dataModel";
import { powerWrites, withPowerObservations } from "./lib/powerSnapshots";
import { invalidateDay } from "./lib/activityDays";
import { requireServerSecret } from "./lib/auth";
import { ratingSeason } from "./lib/ratingSeasonYear";
import { withPlayerGrade } from "./lib/playerGrades";
import { requireRatingVersions } from "../src/lib/utils/domain/rating-versions";
import {
  invalidatePerformanceSnapshot,
  sourceRevision,
} from "./lib/performanceSnapshots";
import { syncPlayerDayPerformanceIndex } from "./lib/playerDayPerformanceIndex";
import { mutation, query } from "./_generated/server";
import { mutationGeneric, queryGeneric } from "convex/server";
import { ConvexError, convexToJson, v } from "convex/values";
import { normalizeTimestampFields, toUtcTimestamp } from "./lib/timestamps";

const TABLES = new Set([
  "playerDayStatLines",
  "playerWeekStatLines",
  "teamDayStatLines",
  "teamWeekStatLines",
]);

/** The identical warm request is cacheable by Convex until its source changes. */
export const historicalSeasonRows = query({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    table: v.union(v.literal("playerSplitStatLines"), v.literal("playerTotalStatLines"), v.literal("playerNhlStatLines")),
    knownDigest: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { serverSecret, seasonId, table, knownDigest },
  ): Promise<{ oversized?: true; digest?: string; payload?: string }> => {
    requireServerSecret(serverSecret);
    const season = await ctx.db.get(seasonId);
    if (!season) throw Error("Historical season missing");
    const rows = await ctx.db.query(table)
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .take(4001);
    if (rows.length > 4000) return { oversized: true as const };
    const projected = table === "playerNhlStatLines"
      ? rows.map((row) => {
          const { _id, playerId, age, posGroup, nhlTeam, GP, G, A, P, PPP, SOG, HIT, BLK, TOI, GA, SA, SV, W, seasonRating, overallRating, salary } = row as Doc<"playerNhlStatLines">;
          return { _id, playerId, seasonId, age, posGroup, nhlTeam, GP, G, A, P, PPP, SOG, HIT, BLK, TOI, GA, SA, SV, W, seasonRating, overallRating, salary };
        })
      : rows.map((row) => ({ ...row, id: row._id }));
    const payload = JSON.stringify(convexToJson(projected));
    const bytes = new TextEncoder().encode(payload);
    // Large scopes use the existing paginated reader.
    if (bytes.byteLength > 900_000) return { oversized: true as const };
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    return {
      digest,
      ...(season.isActive || digest !== knownDigest ? { payload } : {}),
    };
  },
});

const AGGREGATE_KEYS: Record<string, string[]> = {
  playerDayStatLines: ["seasonId", "gshlTeamId", "playerId", "weekId", "date"],
  playerWeekStatLines: ["seasonId", "gshlTeamId", "playerId", "weekId"],
  playerSplitStatLines: ["seasonId", "seasonType", "gshlTeamId", "playerId"],
  playerTotalStatLines: ["seasonId", "seasonType", "playerId"],
  playerCareerSplitStatLines: ["gshlTeamId", "playerId", "seasonType"],
  playerCareerTotalStatLines: ["playerId", "seasonType"],
  playerNhlStatLines: ["seasonId", "playerId"],
  teamDayStatLines: ["seasonId", "gshlTeamId", "weekId", "date"],
  teamWeekStatLines: ["seasonId", "weekId", "gshlTeamId"],
  teamSeasonStatLines: ["seasonId", "seasonType", "gshlTeamId"],
};

const CAREER_TABLES = new Set([
  "playerCareerSplitStatLines",
  "playerCareerTotalStatLines",
]);

const SEASON_TABLES = new Set([
  "weeks",
  "teams",
  "matchups",
  "playerDayStatLines",
  "playerWeekStatLines",
  "playerSplitStatLines",
  "playerTotalStatLines",
  "playerNhlStatLines",
  "teamDayStatLines",
  "teamWeekStatLines",
  "teamSeasonStatLines",
]);

const PATCH_TABLES = new Set([
  "playerSplitStatLines",
  "players",
  "matchups",
  "teamDayStatLines",
  "teamWeekStatLines",
  "teamSeasonStatLines",
]);

function requireAggregateTable(table: string): string[] {
  const fields = AGGREGATE_KEYS[table];
  if (!fields) throw new Error(`Unsupported aggregate table: ${table}`);
  return fields;
}

function normalizeAggregateDoc(
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const doc = { ...row };
  const id = doc.id;
  delete doc.id;
  delete doc._id;
  delete doc._creationTime;
  doc.legacyId ??=
    typeof id === "string" || typeof id === "number" ? String(id) : undefined;
  return normalizeTimestampFields(table, doc);
}

function diagnosticValue(value: unknown): string {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  return value === null || value === undefined ? "" : JSON.stringify(value);
}

function dailyIdentity(player: Record<string, unknown> & { _id: string }) {
  const {
    fullName,
    firstName,
    lastName,
    nhlApiId,
    nhlTeam,
    nhlPos,
    posGroup,
    isActive,
  } = player;
  return {
    id: player._id,
    fullName,
    firstName,
    lastName,
    nhlApiId,
    nhlTeam,
    nhlPos,
    posGroup,
    isActive,
  };
}

export const dailyPlayers = query({
  args: {
    serverSecret: v.string(),
    playerIds: v.array(v.id("players")),
    nhlIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (
      args.playerIds.length + args.nhlIds.length > 100 ||
      args.nhlIds.some((id) => !id.trim())
    )
      throw new Error("Invalid daily player scope");
    const [roster, participants] = await Promise.all([
      Promise.all(args.playerIds.map((id) => ctx.db.get(id))),
      Promise.all(
        args.nhlIds.map((id) =>
          ctx.db
            .query("players")
            .withIndex("by_nhlApiId", (q) => q.eq("nhlApiId", id))
            .take(2),
        ),
      ),
    ]);
    // Two matches are sufficient to flag an ambiguous official ID.
    return [...roster, ...participants.flat()].flatMap((row) =>
      row ? [dailyIdentity(row)] : [],
    );
  },
});

export const unlinkedDailyPlayers = query({
  args: { serverSecret: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    // The optional string index sorts missing and null before the empty string.
    const page = await ctx.db
      .query("players")
      .withIndex("by_nhlApiId", (q) => q.lte("nhlApiId", ""))
      .paginate({ cursor: args.cursor, numItems: 150 });
    return {
      items: page.page.map(dailyIdentity),
      nextCursor: page.isDone ? null : page.continueCursor,
    };
  },
});

export const listWeekRows = queryGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    gshlTeamId: v.optional(v.id("teams")),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (!TABLES.has(args.table)) {
      throw new Error(`Unsupported maintenance scope table: ${args.table}`);
    }
    const base = ctx.db.query(args.table as never);
    const scoped = args.gshlTeamId
      ? base.withIndex("by_seasonId_weekId_gshlTeamId" as never, (q: any) =>
          q
            .eq("seasonId", args.seasonId)
            .eq("weekId", args.weekId)
            .eq("gshlTeamId", args.gshlTeamId),
        )
      : base.withIndex("by_weekId" as never, (q: any) =>
          q.eq("weekId", args.weekId),
        );
    const page = await scoped.paginate({
      cursor: args.cursor,
      numItems: args.table === "playerDayStatLines" ? 150 : 50,
    });
    if (page.page.some((row) => row.seasonId !== args.seasonId))
      throw Error("Week rows do not belong to the requested season");
    return {
      items: page.page.map(
        (row: Record<string, unknown> & { _id: string }) => ({
          ...row,
          id: row._id,
        }),
      ),
      nextCursor: page.isDone ? null : page.continueCursor,
      hasMore: !page.isDone,
    };
  },
});

export const careerSourceRevisions = query({
  args: { serverSecret: v.string(), seasonIds: v.array(v.id("seasons")) },
  handler: async (ctx, { serverSecret, seasonIds }) => {
    requireServerSecret(serverSecret);
    if (seasonIds.length > 64) throw Error("Too many history seasons");
    return Promise.all(
      seasonIds.map(async (seasonId) => ({
        seasonId,
        splits: await sourceRevision(ctx.db, seasonId, "playerSplitStatLines"),
        totals: await sourceRevision(ctx.db, seasonId, "playerTotalStatLines"),
      })),
    );
  },
});

// Keep evidence-heavy NHL documents on small pages.
function pageSize(table: string) {
  return table.startsWith("player") && table !== "playerNhlStatLines"
    ? 250
    : 50;
}

export const listSeasonRows = queryGeneric({
  args: {
    includePowerObservations: v.optional(v.boolean()),
    serverSecret: v.string(),
    table: v.string(),
    seasonId: v.id("seasons"),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (!SEASON_TABLES.has(args.table)) {
      throw new Error(`Unsupported season scope table: ${args.table}`);
    }
    const page = await ctx.db
      .query(args.table as never)
      .withIndex("by_seasonId" as never, (q: any) =>
        q.eq("seasonId", args.seasonId),
      )
      .paginate({
        cursor: args.cursor,
        numItems: pageSize(args.table),
        maximumBytesRead: 2_000_000,
      });
    const items =
      args.includePowerObservations && args.table === "teamWeekStatLines"
        ? await Promise.all(
            (page.page as unknown as Doc<"teamWeekStatLines">[]).map((row) =>
              withPowerObservations(ctx.db as never, row),
            ),
          )
        : page.page;
    return {
      items: items.map((row: Record<string, unknown> & { _id: string }) => ({
        ...row,
        id: row._id,
      })),
      nextCursor: page.isDone ? null : page.continueCursor,
      hasMore: !page.isDone,
    };
  },
});

export const latestPlayerDayDate = queryGeneric({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    onOrBefore: v.string(),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const row = (await ctx.db
      .query("playerDayStatLines")
      .withIndex("by_seasonId_date", (q: any) =>
        q.eq("seasonId", args.seasonId).lte("date", args.onOrBefore),
      )
      .order("desc")
      .first()) as unknown as { date?: unknown } | null;
    return typeof row?.date === "string" ? row.date.slice(0, 10) : null;
  },
});

export const listPlayerDayDateRows = query({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    date: v.optional(v.string()),
    through: v.optional(v.string()),
    teamId: v.optional(v.id("teams")),
    projection: v.optional(
      v.union(v.literal("lineup"), v.literal("presence"), v.literal("roster")),
    ),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const { seasonId, teamId, date, projection } = args;
    const through =
      args.through ?? (projection === "lineup" ? undefined : date);
    if (!date && projection !== "lineup") throw Error("Date required");
    const table = ctx.db.query("playerDayStatLines");
    const range = teamId
      ? table.withIndex("by_seasonId_gshlTeamId_date", (q) => {
          const scope = q.eq("seasonId", seasonId).eq("gshlTeamId", teamId);
          const start = date ? scope.gte("date", date) : scope;
          return through ? start.lte("date", through) : start;
        })
      : table.withIndex("by_seasonId_date", (q) => {
          const scope = q.eq("seasonId", seasonId);
          const start = date ? scope.gte("date", date) : scope;
          return through ? start.lte("date", through) : start;
        });
    const page = await range.paginate({
      cursor: args.cursor,
      numItems: projection ? 300 : 100,
    });
    return {
      items: page.page.map((row) => {
        if (!projection) return { ...row, id: row._id };
        const presence = {
          seasonId,
          date: row.date,
          playerId: row.playerId,
          gshlTeamId: row.gshlTeamId,
        };
        if (projection === "presence") return presence;
        if (projection === "roster")
          return { ...presence, dailyPos: row.dailyPos };
        return {
          ...presence,
          id: row._id,
          updatedAt: toUtcTimestamp(row.updatedAt) ?? row.updatedAt,
          ...Object.fromEntries(
            lineupDayFields
              .filter((k) => row[k] !== undefined)
              .map((k) => [k, row[k]]),
          ),
        };
      }),
      nextCursor: page.isDone ? null : page.continueCursor,
      hasMore: !page.isDone,
    };
  },
});

export const latestPlayerDayPositions = queryGeneric({
  args: {
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    playerIds: v.array(v.id("players")),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (args.playerIds.length > 100) {
      throw new Error("Latest PlayerDay positions are limited to 100 players");
    }
    const rows = await Promise.all(
      [...new Set(args.playerIds)].map(async (playerId) => {
        const row = (await ctx.db
          .query("playerDayStatLines")
          .withIndex("by_seasonId_playerId_date", (q: any) =>
            q.eq("seasonId", args.seasonId).eq("playerId", playerId),
          )
          .order("desc")
          .first()) as unknown as {
          date?: unknown;
          nhlPos?: unknown;
          playerId?: unknown;
        } | null;
        if (!row) return null;
        return {
          date: typeof row.date === "string" ? row.date.slice(0, 10) : "",
          nhlPos: row.nhlPos,
          playerId,
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

export const listAggregateRows = queryGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    seasonId: v.optional(v.id("seasons")),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    requireAggregateTable(args.table);
    const careerTable = CAREER_TABLES.has(args.table);
    if (!careerTable && !args.seasonId) {
      throw new Error(`seasonId is required for ${args.table}`);
    }
    const base = ctx.db.query(args.table as never);
    const scoped = careerTable
      ? base
      : base.withIndex("by_seasonId" as never, (q: any) =>
          q.eq("seasonId", args.seasonId),
        );
    const page = await scoped.paginate({
      cursor: args.cursor,
      numItems: pageSize(args.table),
      maximumBytesRead: 2_000_000,
    });
    return {
      items: page.page.map(
        (row: Record<string, unknown> & { _id: string }) => ({
          ...row,
          id: row._id,
        }),
      ),
      nextCursor: page.isDone ? null : page.continueCursor,
      hasMore: !page.isDone,
    };
  },
});

export const upsertAggregateRows = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    rows: v.array(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const keyFields = requireAggregateTable(args.table);
    if (args.rows.length > 25) {
      throw new Error("Aggregate writes are limited to 25 rows per mutation");
    }
    const indexName = `by_${keyFields.join("_")}`;
    const now = Date.now();
    let updated = 0;
    let inserted = 0;
    const seasonFor = ratingSeason(ctx.db);
    const changedSeasons = new Set<unknown>();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    const power = powerWrites(ctx.db, args.table);
    for (const rawRow of args.rows) {
      let doc = normalizeAggregateDoc(args.table, rawRow);
      try {
        const existing = (await ctx.db
          .query(args.table as never)
          .withIndex(indexName as never, (q: any) => {
            // Dynamic table/index dispatch is constrained by AGGREGATE_KEYS.
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            let range = q;
            for (const field of keyFields) {
              // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
              range = range.eq(field, doc[field]);
            }
            return range;
          })
          .first()) as unknown as
          | (Record<string, unknown> & {
              _id: string;
            })
          | null;
        await power.prepare(existing, doc);
        doc = await withPlayerGrade(args.table, existing, doc, seasonFor);
        await invalidateDay(
          // Generic maintenance mutations use the same deployment schema.
          // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
          ctx.db,
          args.table,
          existing ?? undefined,
          {
            ...existing,
            ...doc,
          },
        );
        if (existing) {
          await ctx.db.patch(
            existing._id as never,
            {
              ...doc,
              updatedAt: doc.updatedAt ?? now,
            } as never,
          );
          if (args.table === "playerDayStatLines") {
            await syncPlayerDayPerformanceIndex(
              // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
              ctx.db,
              args.table,
              existing._id,
              { ...existing, ...doc },
            );
          } else changedSeasons.add(doc.seasonId);
          updated += 1;
        } else {
          const id = await ctx.db.insert(args.table as never, {
            ...doc,
            createdAt: doc.createdAt ?? now,
            updatedAt: doc.updatedAt ?? now,
          });
          if (args.table === "playerDayStatLines") {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            await syncPlayerDayPerformanceIndex(ctx.db, args.table, id, doc);
          } else changedSeasons.add(doc.seasonId);
          inserted += 1;
        }
      } catch (error) {
        throw new ConvexError({
          code: "AGGREGATE_ROW_UPSERT_FAILED",
          table: args.table,
          indexName,
          key: Object.fromEntries(
            keyFields.map((field) => [field, diagnosticValue(doc[field])]),
          ),
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    for (const seasonId of changedSeasons) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
      await invalidatePerformanceSnapshot(ctx.db, args.table, seasonId);
    }
    await power.flush();
    return { updated, inserted };
  },
});

export const deleteAggregateRows = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    ids: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    requireAggregateTable(args.table);
    if (args.ids.length > 50) {
      throw new Error("Aggregate deletes are limited to 50 rows per mutation");
    }
    let deleted = 0;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    const power = powerWrites(ctx.db, args.table);
    for (const id of args.ids) {
      const normalizedId = ctx.db.normalizeId(args.table as never, id) as
        | string
        | null;
      if (!normalizedId) continue;
      const row = (await ctx.db.get(normalizedId as never)) as unknown;
      if (!row) continue;
      await power.prepare(row as Record<string, unknown>);
      await invalidateDay(
        // Generic maintenance mutations use the same deployment schema.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        ctx.db,
        args.table,
        row as Record<string, unknown>,
      );
      await syncPlayerDayPerformanceIndex(
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        ctx.db as any,
        args.table,
        normalizedId,
        null,
      );
      await invalidatePerformanceSnapshot(
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        ctx.db as any,
        args.table,
        (row as Record<string, unknown>).seasonId,
      );
      await ctx.db.delete(normalizedId as never);
      deleted += 1;
    }
    await power.flush();
    return { deleted };
  },
});

export const patchRowsById = mutationGeneric({
  args: {
    serverSecret: v.string(),
    table: v.string(),
    rows: v.array(
      v.object({
        id: v.string(),
        data: v.record(v.string(), v.any()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (!PATCH_TABLES.has(args.table)) {
      throw new Error(`Unsupported maintenance patch table: ${args.table}`);
    }
    if (args.rows.length > 25) {
      throw new Error(
        "Maintenance patches are limited to 25 rows per mutation",
      );
    }
    let updated = 0;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    const power = powerWrites(ctx.db, args.table);
    for (const entry of args.rows) {
      const id = ctx.db.normalizeId(args.table as never, entry.id) as
        | string
        | null;
      const existing = id
        ? ((await ctx.db.get(id as never)) as Record<string, unknown> | null)
        : null;
      if (!id || !existing) {
        throw new ConvexError({
          code: "MAINTENANCE_PATCH_ROW_NOT_FOUND",
          table: args.table,
          id: entry.id,
        });
      }
      const patch = { ...entry.data };
      requireRatingVersions(args.table, patch);
      if (args.table === "matchups")
        await checkMatchupPreview(ctx.db, existing, patch);
      if (args.table === "playerSplitStatLines") {
        const date: unknown = patch.lastRosterDate;
        if (
          Object.keys(patch).length !== 1 ||
          typeof date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          existing.lastRosterDate
        )
          throw new Error("Only missing split roster dates may be filled");
      }
      if (args.table === "players" && patch.gshlTeamId === null) {
        patch.gshlTeamId = undefined;
      }
      await power.prepare(existing, patch);
      await ctx.db.patch(id as never, patch);
      await invalidatePerformanceSnapshot(
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        ctx.db as any,
        args.table,
        existing.seasonId,
      );
      updated += 1;
    }
    await power.flush();
    return { updated };
  },
});

/** Native stats and calibrated grades commit with the score index. */
export const patchPlayerDays = mutation({
  args: {
    guard: v.optional(
      v.object({
        source: v.union(v.literal("backfill"), v.literal("daily")),
        groups: v.array(
          v.object({
            teamId: v.id("teams"),
            date: v.string(),
            members: v.array(
              v.object({
                id: v.id("playerDayStatLines"),
                revision: v.string(),
              }),
            ),
          }),
        ),
      }),
    ),
    serverSecret: v.string(),
    seasonId: v.id("seasons"),
    rows: v.array(
      v.object({
        id: v.id("playerDayStatLines"),
        expectedSource: v.optional(v.string()),
        expectedUpdatedAt: v.optional(v.union(v.number(), v.null())),
        data: v.record(v.string(), v.any()),
      }),
    ),
  },
  handler: async (ctx, { serverSecret, seasonId, rows, guard }) => {
    requireServerSecret(serverSecret);
    if (
      !rows.length ||
      rows.length > 50 ||
      new Set(rows.map((r) => r.id)).size !== rows.length
    )
      throw Error("Expected 1 to 50 unique player days");
    const table = "playerDayStatLines";
    const checked = new Set<string>();
    const seasonFor = ratingSeason(ctx.db);
    const dailyWrites =
      guard?.source === "daily" ? new Set(rows.map((row) => row.id)) : null;
    const verified = new Map<string, Doc<"playerDayStatLines">>();
    const priorRosters = new Map<string, Set<string>>();
    if (guard) {
      if (
        guard.groups.length > rows.length ||
        guard.groups.reduce((n, g) => n + g.members.length, 0) > 200
      )
        throw Error("Invalid team-day batch");
      for (const group of guard.groups) {
        const expected = new Map(group.members.map((m) => [m.id, m.revision]));
        const current = await ctx.db
          .query(table)
          .withIndex("by_seasonId_gshlTeamId_date", (q) =>
            q
              .eq("seasonId", seasonId)
              .eq("gshlTeamId", group.teamId)
              .eq("date", group.date),
          )
          .take(expected.size + 1);
        if (
          current.length !== expected.size ||
          expected.size !== group.members.length
        )
          throw Error("Team-day membership changed");
        for (const member of current) {
          if (
            (guard.source === "backfill" &&
              member.lineupAccountingFinalized === false) ||
            expected.get(member._id) !==
              lineupDayRevision(
                member,
                toUtcTimestamp(member.updatedAt),
                dailyWrites?.has(member._id),
              )
          )
            throw Error(
              "Team-day changed or is pending, replan before applying",
            );
          verified.set(member._id, member);
        }
      }
    }
    for (const { id, data, expectedUpdatedAt, expectedSource } of rows) {
      const row = guard ? verified.get(id) : await ctx.db.get(id);
      if (
        row?.seasonId !== seasonId ||
        AGGREGATE_KEYS[table]!.some((key) => key in data)
      )
        throw Error("Invalid player day scope");
      if (
        expectedSource !== undefined &&
        daySourceRevision(row) !== expectedSource
      )
        throw Error(
          "Player day statistics changed, recalculate before applying",
        );
      if (
        expectedUpdatedAt !== undefined &&
        (toUtcTimestamp(row.updatedAt) !== expectedUpdatedAt ||
          (guard?.source !== "daily" &&
            row.lineupAccountingFinalized === false))
      )
        throw Error(
          "Player day changed or is pending, rerun the lineup backfill",
        );
      if (
        guard &&
        "ADD" in data &&
        lineupFlag(data.ADD) !== lineupFlag(row.ADD)
      ) {
        if (!row.date) throw Error("Missing acquisition date");
        const prior = previousDay(row.date);
        const key = row.gshlTeamId + "|" + prior;
        let roster = priorRosters.get(key);
        if (!roster) {
          const members = await ctx.db
            .query(table)
            .withIndex("by_seasonId_gshlTeamId_date", (q) =>
              q
                .eq("seasonId", seasonId)
                .eq("gshlTeamId", row.gshlTeamId)
                .eq("date", prior),
            )
            .take(201);
          if (!members.length || members.length > 200)
            throw Error("Missing or oversized acquisition context");
          roster = new Set(members.map((m) => String(m.playerId)));
          priorRosters.set(key, roster);
        }
        if (lineupFlag(data.ADD) !== (roster.has(row.playerId) ? "" : "1"))
          throw Error("Acquisition context changed");
      }
      if (
        (guard?.source === "daily" || "GP" in data) &&
        !checked.has(row.weekId)
      ) {
        const week = await ctx.db.get(row.weekId);
        if (week?.seasonId !== seasonId || week.weeklyRefreshCompletedAt)
          throw Error("Invalid or finalized scoring week");
        checked.add(row.weekId);
      }
      const patch = await withPlayerGrade(
        table,
        row,
        normalizeTimestampFields(table, data),
        seasonFor,
      );
      patch.updatedAt = Math.max(
        Date.now(),
        (toUtcTimestamp(row.updatedAt) ?? 0) + 1,
      );
      const next = { ...row, ...patch };
      await invalidateDay(ctx.db, table, row, next);
      await ctx.db.patch(id, patch);
      if (
        Object.keys(patch).some(
          (k) => !["dailyPos", "fullPos", "bestPos", "updatedAt"].includes(k),
        )
      )
        await syncPlayerDayPerformanceIndex(ctx.db, table, id, next);
    }
    return { updated: rows.length };
  },
});
