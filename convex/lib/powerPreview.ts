import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { rows, startedBy } from "./frontendReads";
import { readPowerSnapshot } from "./powerSnapshots";
import { enrichTeamRows } from "./teamRows";
import { preseasonPower } from "./preseasonPower";
import type { PowerPreviewArgs } from "./types/powerPreview";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { utcTimestampToDateKey } from "./timestamps";
import type {
  PowerRankingWeek,
  PowerRankingWeeklyStat,
} from "../../src/lib/types";
import { projectStandingsPowerHistory } from "./standingsProjection";
import { buildPowerRankings } from "../../src/lib/utils/features/power-rankings";
import { formatWeekLabel } from "../../src/lib/utils/domain/week-label";

export async function powerPreviewReader(
  ctx: QueryCtx,
  scope: {
    seasonId: Id<"seasons">;
    weekId?: Id<"weeks">;
    weekIds?: Id<"weeks">[];
  },
) {
  const season = await ctx.db.get(scope.seasonId);
  if (!season) return () => Promise.resolve(null);

  const [rawTeams, weeks, snapshot] = await Promise.all([
    rows(ctx, "teams", { where: { seasonId: scope.seasonId } }),
    ctx.db
      .query("weeks")
      .withIndex("by_seasonId_startDate", (range) =>
        range.eq("seasonId", scope.seasonId),
      )
      .order("desc")
      .collect(),
    readPowerSnapshot(ctx.db, scope.seasonId),
  ]);
  const teamRows = await enrichTeamRows(ctx, rawTeams, {}, true);

  const byWeek = new Map<Id<"weeks">, Promise<Doc<"teamWeekStatLines">[]>>();
  let preseason: ReturnType<typeof preseasonPower> | undefined;
  function statsFor(weekId: Id<"weeks">) {
    const saved = byWeek.get(weekId);
    if (saved) return saved;
    const stats = ctx.db
      .query("teamWeekStatLines")
      .withIndex("by_seasonId_weekId_gshlTeamId", (range) =>
        range.eq("seasonId", scope.seasonId).eq("weekId", weekId),
      )
      .collect();
    byWeek.set(weekId, stats);
    return stats;
  }
  return async (args: PowerPreviewArgs) => {
    const requestedWeek = args.weekId
      ? weeks.find((week) => week._id === args.weekId)
      : null;
    if (args.weekId && !requestedWeek) return null;
    const today = args.referenceDate ?? leagueDay();
    // Completed weeks use their own snapshot or the nearest older one.
    // Active/upcoming matchups use the latest rankings saved through today.
    const historicalWeek =
      requestedWeek &&
      startedBy(requestedWeek, today) &&
      (!requestedWeek.endDate ||
        (utcTimestampToDateKey(requestedWeek.endDate) ?? today) < today)
        ? requestedWeek
        : null;
    const through = utcTimestampToDateKey(historicalWeek?.startDate) ?? today;
    const eligibleWeeks = weeks.filter((week) => startedBy(week, through));
    const teamIds = new Set(teamRows.map((team) => String(team.id)));
    const rankedWeeks: PowerRankingWeek[] = [];
    const rankedWeeklyStats: PowerRankingWeeklyStat[] = [];

    for (const week of eligibleWeeks) {
      const projected = projectStandingsPowerHistory({
        weeks: [week],
        weeklyStats: snapshot
          ? snapshot.rankings.filter((row) => row.weekId === week._id)
          : await statsFor(week._id),
      });
      const currentTeamStats = projected.weeklyStats.filter((stat) =>
        teamIds.has(String(stat.gshlTeamId)),
      );
      if (!currentTeamStats.length) continue;

      rankedWeeks.push(...projected.weeks);
      rankedWeeklyStats.push(...currentTeamStats);
      if (rankedWeeks.length === 2) break;
    }

    const rankings = buildPowerRankings({
      teams: teamRows,
      weeks: rankedWeeks,
      weeklyStats: rankedWeeklyStats,
      seasonStats:
        args.weekId ||
        rankedWeeklyStats.filter((row) => row.weekId === rankedWeeks[0]?.id)
          .length === teamRows.length
          ? []
          : await rows(ctx, "teamSeasonStatLines", {
              where: { seasonId: scope.seasonId, seasonType: "RS" },
            }),
      preseason:
        rankedWeeks.length || historicalWeek
          ? []
          : await (preseason ??= preseasonPower(ctx, scope.seasonId, today)),
    });
    const requestedTake = Number.isFinite(args.take) ? args.take : 8;
    const limit = Math.min(Math.max(Math.trunc(requestedTake), 1), 16);

    return {
      season: {
        id: String(season._id),
        name: season.name,
        isActive: season.isActive,
      },
      latestWeek: rankings.latestWeek
        ? {
            weekNum: rankings.latestWeek.weekNum,
            ...(rankings.latestWeek.weekType === "PO"
              ? { label: formatWeekLabel(rankings.latestWeek, weeks) }
              : {}),
          }
        : null,
      isPreseason: rankings.isPreseason ?? false,
      entries: rankings.entries.slice(0, limit).map((entry) => ({
        team: {
          id: entry.team.id,
          name: entry.team.name,
          abbr: entry.team.abbr,
          logoUrl: entry.team.logoUrl,
        },
        rank: entry.rank,
        rating: entry.rating,
        ratingChange: entry.ratingChange,
        rankChange: entry.rankChange,
        color: entry.color,
      })),
    };
  };
}
