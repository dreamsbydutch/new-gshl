import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { toUtcTimestamp } from "./timestamps";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { draftNumber } from "../../src/lib/utils/features/draft-history";
import { gshlPerformanceRating } from "../../src/lib/utils/domain/gshl-performance-rating";

export async function draftOwnerTeams(
  ctx: QueryCtx,
  ownerId: Id<"owners">,
  seasonId?: Id<"seasons">,
) {
  const franchises = await ctx.db
    .query("franchises")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .collect();
  const teams = (
    await Promise.all(
      franchises.map((franchise) => {
        const teams = ctx.db.query("teams");
        return seasonId
          ? teams
              .withIndex("by_seasonId_franchiseId", (q) =>
                q.eq("seasonId", seasonId).eq("franchiseId", franchise._id),
              )
              .collect()
          : teams
              .withIndex("by_franchiseId", (q) =>
                q.eq("franchiseId", franchise._id),
              )
              .collect();
      }),
    )
  ).flat();

  return teams;
}

export async function draftSeasonSummaries(
  ctx: QueryCtx,
  teams: Doc<"teams">[],
  args: { ownerId?: Id<"owners">; seasonIds: Id<"seasons">[] },
) {
  const seasonIds = [
    ...new Set([...args.seasonIds, ...teams.map((t) => t.seasonId)]),
  ];
  if (seasonIds.length > 64) throw Error("Too many draft seasons");
  const requested = new Set(args.seasonIds);
  const snapshots = new Map<string, { teamId: string; raw: string }>();
  const groups = (
    await Promise.all(
      seasonIds.map(async (seasonId) => {
        const teamIds = new Set(
          teams
            .filter((team) => team.seasonId === seasonId)
            .map((team) => team._id),
        );
        const [season, stats, awards] = await Promise.all([
          ctx.db.get(seasonId),
          !requested.has(seasonId)
            ? Promise.all(
                [...teamIds].map((teamId) =>
                  ctx.db
                    .query("teamSeasonStatLines")
                    .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
                      q
                        .eq("seasonId", seasonId)
                        .eq("seasonType", "RS")
                        .eq("gshlTeamId", teamId),
                    )
                    .collect(),
                ),
              ).then((groups) => groups.flat())
            : ctx.db
                .query("teamSeasonStatLines")
                .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
                  q.eq("seasonId", seasonId).eq("seasonType", "RS"),
                )
                .collect(),
          teamIds.size
            ? ctx.db
                .query("teamAwards")
                .withIndex("by_seasonId_award", (q) =>
                  q.eq("seasonId", seasonId).eq("award", "calder"),
                )
                .collect()
            : [],
        ]);
        if (!season) return null;
        const stat = stats.find((row) => teamIds.has(row.gshlTeamId));
        if (stat?.draftMeritSnapshot)
          snapshots.set(seasonId, {
            teamId: stat.gshlTeamId,
            raw: stat.draftMeritSnapshot,
          });
        const end = toUtcTimestamp(season.endDate);
        const dayStart = Date.parse(leagueDay());
        const hasRatings =
          (toUtcTimestamp(season.startDate) ?? Infinity) <= dayStart &&
          stats.some((row) => (draftNumber(row.calderRating) ?? 0) !== 0);
        return {
          ratings: stats.map((row) => ({
            seasonId,
            gshlTeamId: row.gshlTeamId,
            calderRating: draftNumber(row.calderRating),
            calderRk: draftNumber(row.calderRk),
          })),
          owned: teamIds.size > 0,
          id: seasonId,
          name: season.name,
          year: Number(season.year),
          complete: end != null && end < dayStart,
          teamRating:
            (toUtcTimestamp(season.startDate) ?? Infinity) <= dayStart &&
            stats.some((row) => row.performanceRating != null)
              ? stat
                ? gshlPerformanceRating(stat, "teamSeasonStatLines")
                : null
              : null,
          calderRating: hasRatings ? draftNumber(stat?.calderRating) : null,
          calderRank: hasRatings ? draftNumber(stat?.calderRk) : null,
          winner: awards.some(
            (award) =>
              award.award === "calder" &&
              (award.ownerId
                ? award.ownerId === args.ownerId
                : award.teamId !== undefined && teamIds.has(award.teamId)),
          ),
        };
      }),
    )
  )
    .filter((season) => season !== null)
    .sort((a, b) => b.year - a.year);

  const ratings = groups.flatMap((group) =>
    requested.has(group.id) ? group.ratings : [],
  );
  const seasons = groups
    .filter((group) => group.owned)
    .map(({ ratings: _ratings, owned: _owned, ...season }) => season);
  return { ratings, seasons, snapshots };
}
