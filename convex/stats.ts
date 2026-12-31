import { displayPositions } from "../src/lib/utils/domain/player-positions";
import { readPerformanceColumns } from "./lib/performanceSnapshots";
import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import type { StatsResult, StatsRow } from "../src/lib/types/stats-browser";
import {
  finishStatsPage,
  statsPageLines,
  statsColumns,
} from "../src/lib/utils/features/stats-browser";
import { performanceDisplayStats } from "../src/lib/utils/features/performances";

/** Public hockey statistics only; owner offers and other private data never enter this projection. */
export const browse = query({
  args: {
    seasonId: v.id("seasons"),
    weekId: v.optional(v.id("weeks")),
    teamId: v.optional(v.id("teams")),
    seasonType: v.union(v.literal("RS"), v.literal("PO"), v.literal("LT")),
    position: v.union(
      v.literal("skater"),
      v.literal("goalie"),
      v.literal("C"),
      v.literal("LW"),
      v.literal("RW"),
      v.literal("D"),
    ),
    stat: v.string(),
    direction: v.union(v.literal("asc"), v.literal("desc")),
    page: v.number(),
  },
  handler: async (ctx, args): Promise<StatsResult> => {
    if (
      !Number.isInteger(args.page) ||
      args.page < 0 ||
      !statsColumns(args.position).some((stat) => stat === args.stat)
    )
      throw new ConvexError("Choose a valid statistic and page.");
    const season = await ctx.db.get(args.seasonId);
    if (!season) throw new ConvexError("This season is unavailable.");
    if (args.weekId) {
      const week = await ctx.db.get(args.weekId);
      if (week?.seasonId !== args.seasonId)
        throw new ConvexError("Choose a week in this season.");
    }
    if (args.teamId) {
      const team = await ctx.db.get(args.teamId);
      if (team?.seasonId !== args.seasonId)
        throw new ConvexError("Choose a team in this season.");
    }
    const columns = statsColumns(args.position);
    // Reuse a verified totals snapshot. Team and week filters already have narrower indexes.
    const compact =
      args.weekId || args.teamId
        ? null
        : await readPerformanceColumns(ctx, season, "playerTotalStatLines", [
            "id",
            "playerId",
            "teamIds",
            "seasonType",
            "position",
            "nhlPos",
            "nhlTeam",
            ...columns,
          ]);
    const source = compact
      ? compact
          .filter((line) => line.seasonType === args.seasonType)
          .map((line) => ({
            _id: line.id,
            playerId: line.playerId as Id<"players">,
            gshlTeamIds: line.teamIds as Id<"teams">[],
            nhlPos: line.nhlPos,
            nhlTeam: line.nhlTeam,
            posGroup: line.position,
            GP: line.stats.GP,
            projected: line.stats,
          }))
      : args.weekId
        ? await ctx.db
            .query("playerWeekStatLines")
            .withIndex("by_seasonId_weekId_gshlTeamId", (q) => {
              const range = q
                .eq("seasonId", args.seasonId)
                .eq("weekId", args.weekId!);
              return args.teamId ? range.eq("gshlTeamId", args.teamId) : range;
            })
            .take(2001)
        : args.teamId
          ? await ctx.db
              .query("playerSplitStatLines")
              .withIndex("by_seasonId_seasonType_gshlTeamId_playerId", (q) =>
                q
                  .eq("seasonId", args.seasonId)
                  .eq("seasonType", args.seasonType)
                  .eq("gshlTeamId", args.teamId!),
              )
              .take(2001)
          : await ctx.db
              .query("playerTotalStatLines")
              .withIndex("by_seasonId_seasonType_playerId", (q) =>
                q
                  .eq("seasonId", args.seasonId)
                  .eq("seasonType", args.seasonType),
              )
              .take(2001);
    if (source.length > 2000)
      throw new ConvexError(
        "This selection is too large. Choose a team or a single week.",
      );
    const memo = <K extends string, T>(read: (id: K) => Promise<T>) => {
      const values = new Map<K, Promise<T>>();
      return (id: K) => {
        const value = values.get(id) ?? read(id);
        values.set(id, value);
        return value;
      };
    };
    const playerOf = memo((id: Id<"players">) => ctx.db.get(id));
    const franchiseOf = memo((id: Id<"franchises">) => ctx.db.get(id));
    const teamOf = memo(async (id: Id<"teams">) => {
      const team = await ctx.db.get(id);
      if (!team) return null;
      const franchise = await franchiseOf(team.franchiseId);
      return {
        id,
        name: franchise?.abbr ?? franchise?.name ?? "Team",
        ownerId: franchise?.ownerId ?? null,
      };
    });
    const kind = args.weekId
      ? "playerWeek"
      : args.teamId
        ? "playerSplit"
        : "playerTotal";
    const lines = await Promise.all(
      source
        .filter((row) => Number(row.GP) > 0)
        .map(async (row) => {
          const stats =
            "projected" in row
              ? row.projected
              : performanceDisplayStats(kind, row, season);
          const positions = (await playerOf(row.playerId))?.nhlPos;
          return {
            id: row._id,
            row,
            positions: positions?.length
              ? positions
              : row.nhlPos?.length
                ? row.nhlPos
                : [row.posGroup],
            stats: Object.fromEntries(
              columns.map((stat) => [stat, stats[stat] ?? null]),
            ),
          };
        }),
    );
    const { lines: candidates, skip, ...page } = statsPageLines(lines, args);
    const named = await Promise.all(
      candidates.map(async (line) => ({
        ...line,
        name: (await playerOf(line.row.playerId))?.fullName ?? "Unknown player",
      })),
    );
    // Only the visible rows need team labels.
    const rows = await Promise.all(
      finishStatsPage(named, args.stat, skip).map(
        async ({ row, ...line }): Promise<StatsRow> => ({
          ...line,
          // Filters above match D, so only the visible label carries sides.
          positions: displayPositions({
            nhlPos: line.positions,
            defenseSides: (await playerOf(row.playerId))?.defenseSides,
          }),
          playerId: row.playerId,
          nhlTeams: row.nhlTeam ?? [],
          teams: (
            await Promise.all(
              ("gshlTeamId" in row
                ? [row.gshlTeamId]
                : (row.gshlTeamIds ?? [])
              ).map(teamOf),
            )
          ).filter((team) => team !== null),
        }),
      ),
    );
    return { ...page, rows };
  },
});
