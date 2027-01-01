import { formatWeekLabel } from "../src/lib/utils/domain/week-label";
import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireActiveUser } from "./lib/auth";
import type { Doc, Id } from "./_generated/dataModel";
import type {
  PerformanceLine,
  PerformanceResult,
  PerformanceRow,
} from "../src/lib/types/performances";
import type { CareerAggregate } from "../src/lib/types/records";
import {
  addCareerPerformances,
  careerLeaders,
  isCareerPerformance,
  mergeCareers,
} from "../src/lib/utils/features/records";
import { topPerformances } from "../src/lib/utils/features/performances";
import {
  PERFORMANCE_TABLES,
  SNAPSHOT_KINDS,
  performanceLine,
  seasonPerformances,
  snapshotVersion,
} from "../src/lib/utils/features/performance-snapshot";
import type { SnapshotTable } from "../src/lib/utils/features/performance-snapshot";
import {
  buildSnapshot,
  careerOwners,
  dayLeaders,
  readSnapshot,
  validateFilters,
} from "./lib/performanceLeaders";
import type { RankedSeasons } from "./lib/types/performanceLeaders";
import { memoizeById } from "../src/lib/utils/core/memo";

const kindValidator = v.union(
  v.literal("playerDay"),
  v.literal("playerWeek"),
  v.literal("playerSplit"),
  v.literal("playerTotal"),
  v.literal("playerNhl"),
  v.literal("teamDay"),
  v.literal("teamWeek"),
  v.literal("teamSeason"),
  v.literal("playerCareer"),
  v.literal("teamCareer"),
);
const filtersValidator = v.object({
  kind: kindValidator,
  stat: v.string(),
  direction: v.union(v.literal("asc"), v.literal("desc")),
  position: v.union(v.literal("all"), v.literal("skater"), v.literal("goalie")),
  seasonType: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  minimumGames: v.optional(v.number()),
  seasonIds: v.array(v.id("seasons")),
});
const snapshotTable = v.union(
  v.literal("playerWeekStatLines"),
  v.literal("playerSplitStatLines"),
  v.literal("playerTotalStatLines"),
  v.literal("playerNhlStatLines"),
  v.literal("teamDayStatLines"),
  v.literal("teamWeekStatLines"),
  v.literal("teamSeasonStatLines"),
);

/** Keeps each ranking query well inside its read limit. */
const SEASONS_PER_QUERY = 10;

/** Rank a batch of seasons from indexed scores or compact snapshots. */
export const rank = internalQuery({
  args: { filters: filtersValidator },
  handler: async (ctx, { filters }): Promise<RankedSeasons> => {
    await requireActiveUser(ctx);
    validateFilters(filters);
    if (filters.kind === "playerDay") {
      const days = await Promise.all(
        filters.seasonIds.map((id) => dayLeaders(ctx, filters, id)),
      );
      return {
        rows: topPerformances(
          days.flatMap((day) => day.rows),
          filters.stat,
          filters.direction,
        ),
        careers: [],
        highlightsOnly: days.some((day) => day.highlightsOnly),
        missing: [],
      };
    }
    const ownerOf = careerOwners(ctx);
    const seasons = await Promise.all(
      filters.seasonIds.map(async (seasonId) => {
        const season = await ctx.db.get(seasonId);
        if (!season) return { missing: [], rows: [] };
        const lines = await readSnapshot(ctx, filters, season);
        if (!lines) return { missing: [seasonId], rows: [] };
        const weeks =
          (filters.kind.endsWith("Week") || filters.kind === "teamDay") &&
          filters.seasonType
            ? await ctx.db
                .query("weeks")
                .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
                .collect()
            : null;
        const rows = seasonPerformances(
          lines,
          filters,
          weeks
            ? new Map(weeks.map((week) => [String(week._id), week.weekType]))
            : undefined,
        );
        return {
          missing: [],
          rows:
            filters.kind === "teamCareer"
              ? await Promise.all(
                  rows.map(async (row) => ({
                    ...row,
                    ownerId: await ownerOf(row.teamIds[0] ?? ""),
                  })),
                )
              : rows,
        };
      }),
    );
    const rows = seasons.flatMap((season) => season.rows);
    const career = isCareerPerformance(filters.kind);
    return {
      rows: career
        ? []
        : topPerformances(rows, filters.stat, filters.direction),
      careers: career
        ? [...addCareerPerformances(new Map(), rows, filters.kind)]
        : [],
      highlightsOnly: false,
      missing: seasons.flatMap((season) => season.missing),
    };
  },
});

/** An expired lease can be reclaimed. Source writes invalidate the claim immediately. */
export const beginSnapshot = internalMutation({
  args: { table: snapshotTable, seasonId: v.id("seasons") },
  handler: async (
    ctx,
    { table, seasonId },
  ): Promise<
    { id: Id<"performanceSnapshots">; build: number } | "busy" | null
  > => {
    const [season, existing] = await Promise.all([
      ctx.db.get(seasonId),
      ctx.db
        .query("performanceSnapshots")
        .withIndex("by_seasonId_table", (q) =>
          q.eq("seasonId", seasonId).eq("table", table),
        )
        .unique(),
    ]);
    if (!season) return null;
    const version = snapshotVersion(season);
    if (existing?.status === "ready" && existing.version === version)
      return null;
    const buildStartedAt = Date.now();
    if (
      existing?.status === "building" &&
      existing.version === version &&
      buildStartedAt - (existing.buildStartedAt ?? 0) < 30000
    )
      return "busy";
    const build = (existing?.build ?? 0) + 1;
    const claim = {
      status: "building" as const,
      build,
      version,
      buildStartedAt,
    };
    if (existing) {
      await ctx.db.patch(existing._id, claim);
      return { id: existing._id, build };
    }
    const id = await ctx.db.insert("performanceSnapshots", {
      seasonId,
      table,
      rows: 0,
      ...claim,
    });
    return { id, build };
  },
});

/** One page of a season's source rows, reduced to what leaderboards use. */
export const scan = internalQuery({
  args: {
    table: snapshotTable,
    seasonId: v.id("seasons"),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (
    ctx,
    { table, seasonId, cursor },
  ): Promise<{ lines: PerformanceLine[]; cursor: string; done: boolean }> => {
    const season = await ctx.db.get(seasonId);
    const result = await ctx.db
      .query(table)
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .paginate({ cursor, numItems: 500 });
    return {
      lines: result.page.map((row) =>
        performanceLine(SNAPSHOT_KINDS[table], row, season ?? {}),
      ),
      cursor: result.continueCursor,
      done: result.isDone,
    };
  },
});

export const storeSnapshot = internalMutation({
  args: {
    id: v.id("performanceSnapshots"),
    build: v.number(),
    rows: v.number(),
    columns: v.array(v.object({ name: v.string(), values: v.string() })),
  },
  handler: async (ctx, { id, build, rows, columns }) => {
    const snapshot = await ctx.db.get(id);
    if (snapshot?.status !== "building" || snapshot.build !== build) return;
    const stored = new Map(
      (
        await ctx.db
          .query("performanceSnapshotColumns")
          .withIndex("by_snapshotId_name", (q) => q.eq("snapshotId", id))
          .collect()
      ).map((column) => [column.name, column]),
    );
    for (const { name, values } of columns) {
      const column = stored.get(name);
      stored.delete(name);
      if (!column)
        await ctx.db.insert("performanceSnapshotColumns", {
          snapshotId: id,
          name,
          values,
        });
      else if (column.values !== values)
        await ctx.db.patch(column._id, { values });
    }
    for (const column of stored.values()) await ctx.db.delete(column._id);
    await ctx.db.patch(id, { status: "ready", rows });
  },
});

const rowValidator = v.object({
  id: v.string(),
  season: v.string(),
  playerId: v.union(v.string(), v.null()),
  teamIds: v.array(v.string()),
  weekId: v.union(v.string(), v.null()),
  period: v.string(),
  position: v.string(),
  stats: v.record(v.string(), v.union(v.number(), v.null())),
  name: v.string(),
  team: v.string(),
  franchiseId: v.optional(v.string()),
  ownerId: v.optional(v.string()),
  ownerName: v.optional(v.string()),
});
export const hydrate = internalQuery({
  args: { kind: kindValidator, rows: v.array(rowValidator) },
  handler: async (ctx, { kind, rows }): Promise<PerformanceRow[]> => {
    await requireActiveUser(ctx);
    if (rows.length > 100) throw new Error("Too many performances");
    type TeamIdentity = { name: string; ownerId?: Id<"owners"> };
    const calendars = new Map<string, Promise<Doc<"weeks">[]>>();
    function calendar(seasonId: Id<"seasons">) {
      let pending = calendars.get(seasonId);
      if (!pending) {
        pending = ctx.db
          .query("weeks")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
          .collect();
        calendars.set(seasonId, pending);
      }
      return pending;
    }
    const teamsById = new Map<string, Promise<TeamIdentity>>();
    const franchisesById = new Map<string, Promise<TeamIdentity>>();
    const ownerNamesById = new Map<string, Promise<string>>();
    const teamIdentity = (id: string): Promise<TeamIdentity> => {
      const cached = teamsById.get(id);
      if (cached) return cached;
      const pending = ctx.db.get(id as Id<"teams">).then((team) => {
        if (!team) return { name: "Unknown team" };
        let identity = franchisesById.get(team.franchiseId);
        if (!identity) {
          identity = ctx.db.get(team.franchiseId).then((franchise) => ({
            name: franchise?.name ?? "Unknown team",
            ownerId: franchise?.ownerId,
          }));
          franchisesById.set(team.franchiseId, identity);
        }
        return identity;
      });
      teamsById.set(id, pending);
      return pending;
    };
    const ownerName = (id: Id<"owners">): Promise<string> => {
      let name = ownerNamesById.get(id);
      if (!name) {
        name = ctx.db
          .get(id)
          .then(
            (owner) =>
              [
                owner?.nickName?.trim(),
                [owner?.firstName, owner?.lastName].filter(Boolean).join(" "),
              ].find((value) => value?.trim()) ?? "Owner unavailable",
          );
        ownerNamesById.set(id, name);
      }
      return name;
    };
    const seasonOf = memoizeById((id) => ctx.db.get(id as Id<"seasons">));
    const weekOf = memoizeById((id) => ctx.db.get(id as Id<"weeks">));
    const playerOf = memoizeById(async (id) => {
      const playerId = ctx.db.normalizeId("players", id);
      return playerId
        ? ctx.db.get(playerId)
        : ctx.db
            .query("players")
            .withIndex("by_legacyId", (q) => q.eq("legacyId", id))
            .first();
    });
    const table = PERFORMANCE_TABLES[kind];
    return Promise.all(
      rows.map(async (row) => {
        // Only the final combined winners need their full source documents.
        if (!isCareerPerformance(kind)) {
          const id =
            ctx.db.normalizeId(table, row.id) ??
            (kind === "playerDay"
              ? ctx.db.normalizeId("playerDayHighlights", row.id)
              : null);
          const document: Record<string, unknown> | null = id
            ? await ctx.db.get(id)
            : null;
          if (!document)
            throw new ConvexError(
              "Performance records changed. Please run the comparison again.",
            );
          const season = await seasonOf(String(document.seasonId));
          const { date, seasonType, ...line } = performanceLine(
            kind,
            { ...document, _id: row.id },
            season ?? {},
          );
          row = {
            ...row,
            ...line,
            season: season?.name ?? "Unknown season",
            period: date ?? seasonType ?? "Season",
            team: Array.isArray(document.nhlTeam)
              ? document.nhlTeam.join(" / ")
              : "",
          };
        }
        const [player, identities, week] = await Promise.all([
          row.playerId ? playerOf(row.playerId) : null,
          Promise.all(row.teamIds.map(teamIdentity)),
          row.period === "Season" && row.weekId ? weekOf(row.weekId) : null,
        ]);
        const teamNames = [...new Set(identities.map((team) => team.name))];
        const ownerId = !row.playerId
          ? row.ownerId
            ? ctx.db.normalizeId("owners", row.ownerId)
            : identities[0]?.ownerId
          : undefined;
        return {
          ...row,
          ...(ownerId ? { ownerId, ownerName: await ownerName(ownerId) } : {}),
          name: row.playerId
            ? (player?.fullName ?? "Unknown player")
            : teamNames.join(" / "),
          team: teamNames.join(" / ") || row.team,
          period: week
            ? formatWeekLabel(
                week,
                week.weekType === "PO" || week.isPlayoffs
                  ? await calendar(week.seasonId)
                  : [],
              )
            : row.period,
        };
      }),
    );
  },
});

export const leaderboard = action({
  args: { filters: filtersValidator },
  handler: async (ctx, { filters }): Promise<PerformanceResult> => {
    validateFilters(filters);
    const seasonIds = [...new Set(filters.seasonIds)];
    if (seasonIds.length === 0 || seasonIds.length > 100)
      throw new Error("Select between 1 and 100 seasons");
    let rows: PerformanceRow[] = [];
    let careers = new Map<string, CareerAggregate>();
    let highlightsOnly = false;
    // The first pass authorizes the user before any snapshot is built.
    let pending = seasonIds;
    for (let attempt = 0; pending.length; attempt++) {
      if (attempt === 3)
        throw new ConvexError(
          "These statistics are being updated. Please try again in a moment.",
        );
      if (attempt > 0) {
        let busy = false;
        for (const seasonId of pending) {
          const building = await buildSnapshot(
            ctx,
            PERFORMANCE_TABLES[filters.kind] as SnapshotTable,
            seasonId,
          );
          busy ||= building;
        }
        // Give concurrent builds time to commit before retrying the bounded read.
        if (busy)
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      }
      const batches: Promise<RankedSeasons>[] = [];
      for (let start = 0; start < pending.length; start += SEASONS_PER_QUERY)
        batches.push(
          ctx.runQuery(internal.performances.rank, {
            filters: {
              ...filters,
              seasonIds: pending.slice(start, start + SEASONS_PER_QUERY),
            },
          }),
        );
      const results = await Promise.all(batches);
      for (const result of results) {
        rows.push(...result.rows);
        careers = mergeCareers(careers, result.careers);
        highlightsOnly ||= result.highlightsOnly;
      }
      pending = results.flatMap((result) => result.missing);
    }
    rows = isCareerPerformance(filters.kind)
      ? careerLeaders(
          careers,
          filters.kind,
          filters.stat,
          filters.direction,
          filters.minimumGames,
        )
      : topPerformances(rows, filters.stat, filters.direction);
    return {
      rows: rows.length
        ? await ctx.runQuery(internal.performances.hydrate, {
            kind: filters.kind,
            rows,
          })
        : [],
      highlightsOnly,
    };
  },
});
