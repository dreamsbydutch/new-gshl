import { leagueDay } from "../../src/lib/utils/core/league-day";
import { utcTimestampToDateKey } from "./timestamps";
import type { MutationCtx } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { buildPreseasonStandingsProjections } from "../../scripts/src/runtime/preseason-projection";
import { powerGrade } from "../../src/lib/utils/domain/team-power";
import { OWNER_PROJECTION_CONFIG } from "../../scripts/src/runtime/owner-projection";
import {
  isFantasySeason,
  selectSeasonScope,
} from "../../src/lib/utils/domain/season-scope";

async function opening(ctx: QueryCtx, seasonId: Id<"seasons">) {
  return ctx.db
    .query("weeks")
    .withIndex("by_seasonId_startDate", (q) => q.eq("seasonId", seasonId))
    .first();
}
function cached(ctx: QueryCtx, seasonId: Id<"seasons">) {
  return ctx.db
    .query("preseasonSnapshots")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .unique();
}

/** A cold deployment still serves projections until the first scheduled refresh. */
export async function preseasonPower(
  ctx: QueryCtx,
  seasonId: Id<"seasons">,
  today = leagueDay(),
) {
  const first = await opening(ctx, seasonId);
  const start = utcTimestampToDateKey(first?.startDate);
  if (!start) return [];
  // Never reconstruct an opening roster from live assignments after the cutoff.
  if (today >= start) {
    const end = utcTimestampToDateKey(first?.endDate) ?? start;
    return today <= end ? ((await cached(ctx, seasonId))?.rankings ?? []) : [];
  }
  return (
    (await cached(ctx, seasonId))?.rankings ?? calculatePreseason(ctx, seasonId)
  );
}

export async function refreshPreseason(
  ctx: MutationCtx,
  seasonId: Id<"seasons">,
) {
  const today = leagueDay();
  const start = utcTimestampToDateKey(
    (await opening(ctx, seasonId))?.startDate,
  );
  if (!start || today >= start) return;
  const old = await cached(ctx, seasonId);
  const rankings = await calculatePreseason(ctx, seasonId);
  if (old && JSON.stringify(old.rankings) === JSON.stringify(rankings)) return;
  if (old) await ctx.db.patch(old._id, { day: today, rankings });
  else
    await ctx.db.insert("preseasonSnapshots", {
      day: today,
      seasonId,
      rankings,
    });
}

async function calculatePreseason(ctx: QueryCtx, seasonId: Id<"seasons">) {
  const season = await ctx.db.get(seasonId);
  if (!season) return [];
  const [teams, seasons] = await Promise.all([
    ctx.db
      .query("teams")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .collect(),
    ctx.db.query("seasons").collect(),
  ]);
  const prior = seasons.filter(
    (row) =>
      Number(row.year) < Number(season.year) &&
      Number(row.year) >= Number(season.year) - 3,
  );
  const [rosters, nhl] = await Promise.all([
    Promise.all(
      teams.map((team) =>
        ctx.db
          .query("players")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", team._id))
          .collect(),
      ),
    ),
    Promise.all(
      prior.map((row) =>
        ctx.db
          .query("playerNhlStatLines")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", row._id))
          .collect(),
      ),
    ),
  ]);
  if (!rosters.some((roster) => roster.length)) return [];
  const ownerSeasons = seasons.filter(
    (row) =>
      isFantasySeason(row) &&
      Number(row.year) < Number(season.year) &&
      Number(row.year) >= Number(season.year) - OWNER_PROJECTION_CONFIG.seasons,
  );
  const [historicalTeams, teamSeasons, franchises] = await Promise.all([
    Promise.all(
      ownerSeasons.map((row) =>
        ctx.db
          .query("teams")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", row._id))
          .collect(),
      ),
    ),
    Promise.all(
      ownerSeasons.map((row) =>
        ctx.db
          .query("teamSeasonStatLines")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", row._id))
          .collect(),
      ),
    ),
    ctx.db.query("franchises").collect(),
  ]);
  return buildPreseasonStandingsProjections({
    season,
    seasons: selectSeasonScope(seasons),
    teams,
    rosters: rosters
      .flat()
      .map((player) => ({ ...player, playerId: player._id })),
    playerNhlRows: nhl.flat(),
    historicalTeams: historicalTeams.flat(),
    teamSeasons: teamSeasons.flat(),
    franchises,
  }).map((row) => ({
    teamId: row.teamId,
    rank: row.rank,
    rating: powerGrade(row.rating, 0),
    projectedWeeklyStats: row.projectedWeeklyStats,
    rosterSize: row.rosterSize,
    goalieQualification: row.goalieQualification,
  }));
}
