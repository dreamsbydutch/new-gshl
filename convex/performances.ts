import { RATING_PROJECTION_REVISION } from "../src/lib/utils/domain/rating-versions";
import { readPerformanceColumns } from "./lib/performanceSnapshots";
import { formatWeekLabel } from "../src/lib/utils/domain/week-label";
import { ConvexError, v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  type ActionCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { requireActiveUser } from "./lib/auth";
import type { Doc, Id } from "./_generated/dataModel";
import {
  PLAYER_DAY_SCORES,
  type PlayerDayScore,
} from "./lib/playerDayPerformanceIndex";
import type {
  PerformanceFilters,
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
import {
  performanceStats,
  topPerformances,
} from "../src/lib/utils/features/performances";
import {
  PERFORMANCE_TABLES,
  performanceLine,
  SNAPSHOT_KINDS,
  seasonPerformances,
  snapshotColumns,
  snapshotFields,
  snapshotVersion,
  type SnapshotTable,
} from "../src/lib/utils/features/performance-snapshot";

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

function validateFilters(filters: Omit<PerformanceFilters, "seasonIds">) {
  if (filters.minimumGames !== undefined && filters.kind.endsWith("Day"))
    throw new Error(
      "Minimum games applies to weekly, season, and career records",
    );
  if (
    filters.minimumGames !== undefined &&
    (!Number.isInteger(filters.minimumGames) ||
      filters.minimumGames < 1 ||
      filters.minimumGames > 100000)
  )
    throw new Error(
      "Minimum games must be a whole number between 1 and 100000",
    );
  if (!["", "RS", "PO", "LT"].includes(filters.seasonType))
    throw new Error("Invalid season type");
  if (!performanceStats(filters.kind).includes(filters.stat))
    throw new Error("Invalid statistic");
  for (const date of [filters.startDate, filters.endDate]) {
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    )
      throw new Error("Invalid date");
  }
  if (
    filters.startDate &&
    filters.endDate &&
    filters.startDate > filters.endDate
  )
    throw new Error("Start date must precede end date");
  if (!filters.kind.endsWith("Day") && (filters.startDate || filters.endDate))
    throw new Error("Date ranges apply to daily performances");
}

/** Keeps each ranking query well inside its read limit. */
const SEASONS_PER_QUERY = 10;
type SeasonFilters = Omit<PerformanceFilters, "seasonIds">;

/** Player days use normalized score indexes; no request-time source scan. */
async function dayLeaders(
  ctx: QueryCtx,
  filters: SeasonFilters,
  seasonId: Id<"seasons">,
): Promise<{ rows: PerformanceRow[]; highlightsOnly: boolean }> {
  const archive = await ctx.db
    .query("seasonDataArchives")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .unique();
  if (archive?.status === "deleting" || archive?.status === "failed")
    throw new Error(
      "This season's archive is being updated. Please try again later.",
    );
  const highlightsOnly = archive?.status === "archived";
  const source = highlightsOnly ? "playerDayHighlights" : "playerDayStatLines";
  const coverage = await ctx.db
    .query("playerDayPerformanceCoverage")
    .withIndex("by_source_season", (q) =>
      q.eq("source", source).eq("seasonId", seasonId),
    )
    .unique();
  if (
    !coverage?.ready ||
    (filters.stat === "Rating" &&
      coverage.projectionRevision !== RATING_PROJECTION_REVISION)
  )
    throw new ConvexError(
      "Player-day comparisons are not ready for this season yet. The league administrator needs to prepare its performance index.",
    );
  if (!PLAYER_DAY_SCORES.includes(filters.stat as PlayerDayScore))
    throw new Error("Invalid player-day statistic");
  const stat = filters.stat as PlayerDayScore;
  const positions =
    filters.position === "all"
      ? (["skater", "goalie"] as const)
      : [filters.position];
  let candidates;
  if (filters.startDate || filters.endDate) {
    // Date-first index prevents examining unrelated days. Refuse oversized
    // ranges instead of silently scanning a season or returning partial tops.
    candidates = await ctx.db
      .query("playerDayPerformanceIndex")
      .withIndex("by_source_seasonId_date", (q) => {
        const range = q.eq("source", source).eq("seasonId", seasonId);
        if (filters.startDate && filters.endDate)
          return range
            .gte("date", filters.startDate)
            .lte("date", filters.endDate);
        if (filters.startDate) return range.gte("date", filters.startDate);
        return range.lte("date", filters.endDate);
      })
      .take(1001);
    if (candidates.length > 1000)
      throw new ConvexError(
        "This date range includes too many player days. Shorten the date range, or remove the date filter to compare indexed season leaders.",
      );
  } else {
    const index =
      stat === "Rating"
        ? "by_source_seasonId_position_scores_Rating_impact_sourceId"
        : (`by_source_seasonId_position_scores_${stat}_sourceId` as const);
    const field = `scores.${stat}` as const;
    candidates = (
      await Promise.all(
        positions.map((position) =>
          ctx.db
            .query("playerDayPerformanceIndex")
            .withIndex(index, (q) =>
              q
                .eq("source", source)
                .eq("seasonId", seasonId)
                .eq("position", position)
                .gte(field, -Number.MAX_VALUE),
            )
            .order(filters.direction)
            .take(100),
        ),
      )
    ).flat();
  }
  // Hydration fills in the rest for the final winners.
  const rows: PerformanceRow[] = candidates
    .filter(
      (row) =>
        positions.includes(row.position) && row.scores[stat] !== undefined,
    )
    .map((row) => ({
      id: row.sourceId,
      season: "",
      playerId: null,
      teamIds: [],
      weekId: null,
      period: "",
      position: row.position,
      stats: {
        [stat]: row.scores[stat]!,
        ...(stat === "Rating" && row.impact != null
          ? { performanceImpact: row.impact }
          : {}),
      },
      name: "",
      team: "",
    }));
  return {
    rows: topPerformances(rows, stat, filters.direction),
    highlightsOnly,
  };
}

/** Lines of a current snapshot, or null when it needs building. */
async function readSnapshot(
  ctx: QueryCtx,
  filters: SeasonFilters,
  season: Doc<"seasons">,
): Promise<PerformanceLine[] | null> {
  if (filters.kind === "playerDay") return null;
  return readPerformanceColumns(
    ctx,
    season,
    PERFORMANCE_TABLES[filters.kind],
    snapshotFields(filters),
  );
}

/** Careers follow the person: team, then franchise, then owner. */
function careerOwners(ctx: QueryCtx) {
  const teams = new Map<string, Promise<string>>();
  const franchises = new Map<string, Promise<string>>();
  const franchiseOwner = async (id: Id<"franchises">) => {
    const franchise = await ctx.db.get(id);
    if (!franchise)
      throw new ConvexError(
        "Historical ownership is missing. Please ask the commissioner to review this record.",
      );
    return String(franchise.ownerId);
  };
  const teamOwner = async (id: string) => {
    const teamId = ctx.db.normalizeId("teams", id);
    const team = teamId ? await ctx.db.get(teamId) : null;
    if (!team)
      throw new ConvexError(
        "A historical team is missing. Please ask the commissioner to review this record.",
      );
    const owner =
      franchises.get(team.franchiseId) ?? franchiseOwner(team.franchiseId);
    franchises.set(team.franchiseId, owner);
    return owner;
  };
  return (id: string) => {
    const owner = teams.get(id) ?? teamOwner(id);
    teams.set(id, owner);
    return owner;
  };
}

interface RankedSeasons {
  rows: PerformanceRow[];
  careers: [string, CareerAggregate][];
  highlightsOnly: boolean;
  /** Seasons without a current snapshot. */
  missing: Id<"seasons">[];
}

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

async function buildSnapshot(
  ctx: ActionCtx,
  table: SnapshotTable,
  seasonId: Id<"seasons">,
) {
  const claim = await ctx.runMutation(internal.performances.beginSnapshot, {
    table,
    seasonId,
  });
  if (claim === "busy") return true;
  if (!claim) return false;
  const lines: PerformanceLine[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: { lines: PerformanceLine[]; cursor: string; done: boolean } =
      await ctx.runQuery(internal.performances.scan, {
        table,
        seasonId,
        cursor,
      });
    lines.push(...page.lines);
    if (page.done) break;
    cursor = page.cursor;
  }
  await ctx.runMutation(internal.performances.storeSnapshot, {
    ...claim,
    rows: lines.length,
    columns: snapshotColumns(lines),
  });
  return false;
}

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
    const memo = <T>(read: (id: string) => Promise<T>) => {
      const values = new Map<string, Promise<T>>();
      return (id: string) => {
        const value = values.get(id) ?? read(id);
        values.set(id, value);
        return value;
      };
    };
    const seasonOf = memo((id) => ctx.db.get(id as Id<"seasons">));
    const weekOf = memo((id) => ctx.db.get(id as Id<"weeks">));
    const playerOf = memo(async (id) => {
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
