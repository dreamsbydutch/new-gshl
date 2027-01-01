import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import { utcTimestampToDateKey } from "./timestamps";
import {
  projectWeeklyScheduleMatchups,
  projectWeeklyScheduleTeam,
} from "./scheduleProjection";
import { isDefined } from "../../src/lib/utils/core/data";

export function calendarRevision(weeks: Doc<"weeks">[]) {
  return JSON.stringify(
    [...weeks]
      .sort((a, b) => String(a._id).localeCompare(String(b._id)))
      .map((week) => [
        week._id,
        week.weekNum,
        week.startDate,
        week.endDate,
        week.gameDays,
        week.isPlayoffs,
        week.updatedAt,
      ]),
  );
}

/** Shared current-team contract for draft generation and publication. */
export async function projectBuilderTeams(
  ctx: QueryCtx,
  teams: Doc<"teams">[],
) {
  return Promise.all(
    teams.map(async (team) => {
      const franchise = await ctx.db.get(team.franchiseId);
      if (!franchise)
        throw new Error("A team is missing its franchise / owner.");
      return {
        id: String(team._id),
        ownerId: String(franchise.ownerId),
        conferenceId: String(team.confId),
        name: franchise.name,
      };
    }),
  );
}

/**
 * Returns the complete public payload for one weekly schedule view.
 *
 * The indexed matchup read and related point reads keep both the payload and
 * the query's reactive dependency set bounded to the selected week.
 */
export function weeklyReader(ctx: QueryCtx, includeRatings = false) {
  const reads = new Map<string, Promise<unknown>>();
  function get<
    T extends "seasons" | "weeks" | "teams" | "franchises" | "conferences",
  >(id: Id<T>) {
    if (!reads.has(id)) reads.set(id, ctx.db.get(id));
    return reads.get(id) as Promise<Doc<T> | null>;
  }
  return async (args: { seasonId: Id<"seasons">; weekId: Id<"weeks"> }) => {
    const [season, week] = await Promise.all([
      get(args.seasonId),
      get(args.weekId),
    ]);
    const today = leagueDay();
    const start = utcTimestampToDateKey(week?.startDate);
    const hasStarted = Boolean(today && start && start <= today);
    const matchupRows = await ctx.db
      .query("matchups")
      .withIndex("by_seasonId_weekId", (q) =>
        q.eq("seasonId", args.seasonId).eq("weekId", args.weekId),
      )
      .collect();

    const referencedTeamIds = Array.from(
      new Set(
        matchupRows.flatMap((matchup) => [
          matchup.awayTeamId,
          matchup.homeTeamId,
        ]),
      ),
    );
    const teamRows = (
      await Promise.all(referencedTeamIds.map((teamId) => get(teamId)))
    ).filter(isDefined);

    const franchiseIds = Array.from(
      new Set(teamRows.map((team) => team.franchiseId)),
    );
    const conferenceIds = Array.from(
      new Set(teamRows.map((team) => team.confId)),
    );
    const [franchiseRows, conferenceRows] = await Promise.all([
      Promise.all(franchiseIds.map((franchiseId) => get(franchiseId))),
      Promise.all(conferenceIds.map((conferenceId) => get(conferenceId))),
    ]);
    const franchisesById = new Map(
      franchiseRows
        .filter(isDefined)
        .map((franchise) => [franchise._id, franchise] as const),
    );
    const conferencesById = new Map(
      conferenceRows
        .filter(isDefined)
        .map((conference) => [conference._id, conference] as const),
    );

    // Final scores are authoritative once recorded. Until then, keep reading
    // weekly totals even after the calendar end date or UTC midnight passes.
    const isInProgress =
      hasStarted &&
      matchupRows.some(
        (matchup) =>
          !matchup.isComplete &&
          !matchup.homeWin &&
          !matchup.awayWin &&
          !matchup.tie,
      );
    const liveStats =
      isInProgress || (includeRatings && hasStarted)
        ? await ctx.db
            .query("teamWeekStatLines")
            .withIndex("by_seasonId_weekId_gshlTeamId", (q) =>
              q.eq("seasonId", args.seasonId).eq("weekId", args.weekId),
            )
            .collect()
        : [];

    return {
      ...(includeRatings
        ? {
            teamStats: liveStats.map((row) => ({
              gshlTeamId: String(row.gshlTeamId),
              ADD: Number(row.ADD) || 0,
            })),
          }
        : {}),
      matchups: projectWeeklyScheduleMatchups(matchupRows, {
        isInProgress,
        categories: season?.categories ?? [],
        teamStats: new Map(
          liveStats
            .filter(isDefined)
            .map((stats) => [String(stats.gshlTeamId), stats]),
        ),
      }),
      teams: teamRows.map((team: Doc<"teams">) =>
        projectWeeklyScheduleTeam(
          team,
          franchisesById.get(team.franchiseId) ?? null,
          conferencesById.get(team.confId) ?? null,
        ),
      ),
    };
  };
}
