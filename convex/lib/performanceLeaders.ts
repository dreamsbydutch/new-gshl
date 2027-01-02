import type {
  PerformanceFilters,
  PerformanceLine,
  PerformanceRow,
} from "../../src/lib/types/performances";
import {
  performanceStats,
  topPerformances,
} from "../../src/lib/utils/features/performances";
import type { ActionCtx, QueryCtx } from "../_generated/server";
import type { SeasonFilters } from "./types/performanceLeaders";
import type { Doc, Id } from "../_generated/dataModel";
import { RATING_PROJECTION_REVISION } from "../../src/lib/utils/domain/rating-versions";
import { ConvexError } from "convex/values";
import { PLAYER_DAY_SCORES } from "./playerDayPerformanceIndex";
import type { PlayerDayScore } from "./playerDayPerformanceIndex";
import { readPerformanceColumns } from "./performanceSnapshots";
import {
  PERFORMANCE_TABLES,
  snapshotColumns,
  snapshotFields,
} from "../../src/lib/utils/features/performance-snapshot";
import type { SnapshotTable } from "../../src/lib/utils/features/performance-snapshot";
import { internal } from "../_generated/api";

export function validateFilters(
  filters: Omit<PerformanceFilters, "seasonIds">,
) {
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

/** Player days use normalized score indexes; no request-time source scan. */
export async function dayLeaders(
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
export async function readSnapshot(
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
export function careerOwners(ctx: QueryCtx) {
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

export async function buildSnapshot(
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
