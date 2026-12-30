import type {
  DatabaseWriter,
  MutationCtx,
  QueryCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import {
  addDays,
  addRunDay,
  clipRuns,
  nextDay,
  previousDay,
  runDays,
  type DayRuns,
} from "../../src/lib/utils/features/roster-tenure";
import { activityRoster } from "./activityDays";
import { utcTimestampToDateKey } from "./timestamps";

/** Days read per extension, well inside one mutation's read limit. */
const EXTENSION_DAYS = 14;

function tenureProgress(db: QueryCtx["db"], seasonId: Id<"seasons">) {
  return db
    .query("rosterTenureProgress")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .unique();
}

/** A changed roster day voids the stored tenure from that day on. */
export async function voidTenure(
  db: DatabaseWriter,
  seasonId: Id<"seasons">,
  date: string,
) {
  const progress = await tenureProgress(db, seasonId);
  if (progress && date <= progress.through)
    await db.patch(progress._id, { through: previousDay(date) });
}

/** Store finished roster days as runs. Today's roster can still change. */
export async function extendTenure(
  ctx: MutationCtx,
  seasonId: Id<"seasons">,
  preview: boolean,
): Promise<{ through: string | null; done: boolean }> {
  const [season, archive, progress] = await Promise.all([
    ctx.db.get(seasonId),
    ctx.db
      .query("seasonDataArchives")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
      .first(),
    tenureProgress(ctx.db, seasonId),
  ]);
  const stored = progress?.through ?? null;
  // Missing source days in an archive are not roster gaps.
  if (
    !season ||
    ["deleting", "archived", "failed"].includes(archive?.status ?? "")
  )
    return { through: stored, done: true };
  const from = stored
    ? nextDay(stored)
    : (
        await ctx.db
          .query("playerDayStatLines")
          .withIndex("by_seasonId_date", (q) =>
            q.eq("seasonId", seasonId).gte("date", "0"),
          )
          .first()
      )?.date;
  const yesterday = previousDay(leagueDay());
  const end = utcTimestampToDateKey(season.endDate) ?? yesterday;
  const last = end < yesterday ? end : yesterday;
  if (!from || from > last) return { through: stored, done: true };
  const limit = addDays(from, EXTENSION_DAYS - 1);
  const through = limit < last ? limit : last;
  const result = { through, done: through === last };
  if (preview) return result;

  const [saved, days] = await Promise.all([
    ctx.db
      .query("rosterTenures")
      .withIndex("by_seasonId_teamId", (q) => q.eq("seasonId", seasonId))
      .collect(),
    activityRoster(ctx.db, seasonId, from, through),
  ]);
  const byTeam = new Map<Id<"teams">, typeof days>();
  for (const day of days.sort((a, b) => a.date.localeCompare(b.date))) {
    const rows = byTeam.get(day.gshlTeamId);
    if (rows) rows.push(day);
    else byTeam.set(day.gshlTeamId, [day]);
  }
  const existing = new Map(saved.map((row) => [row.teamId, row]));
  for (const teamId of new Set([...existing.keys(), ...byTeam.keys()])) {
    const before = existing.get(teamId);
    const clip = (runs: DayRuns) => (stored ? clipRuns(runs, stored) : []);
    const players = new Map(
      (before?.players ?? []).map((row) => [row.playerId, clip(row.runs)]),
    );
    for (const day of byTeam.get(teamId) ?? []) {
      players.set(
        day.playerId,
        addRunDay(players.get(day.playerId) ?? [], day.date),
      );
    }
    const value = {
      players: [...players]
        .filter(([, runs]) => runs.length)
        .map(([playerId, runs]) => ({ playerId, runs })),
    };
    if (before) await ctx.db.patch(before._id, value);
    else await ctx.db.insert("rosterTenures", { seasonId, teamId, ...value });
  }
  if (progress) await ctx.db.patch(progress._id, { through });
  else await ctx.db.insert("rosterTenureProgress", { seasonId, through });
  return result;
}

type RosterDay = { teamId: string; playerId: string; date: string };

/** Daily rosters through `until`, from stored runs plus the weeks since. */
export async function teamRosterDays(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  teamIds: Id<"teams">[],
  weeks: Doc<"weeks">[],
  until: string,
): Promise<RosterDay[]> {
  const progress = await tenureProgress(db, seasonId);
  const recent = progress
    ? weeks.filter(
        (week) =>
          (utcTimestampToDateKey(week.endDate) ?? "") > progress.through &&
          (utcTimestampToDateKey(week.startDate) ?? "9") <= until,
      )
    : [];
  const compact = progress && recent.length <= 3;
  const teams = await Promise.all(
    teamIds.map(async (teamId): Promise<RosterDay[]> => {
      if (!compact)
        return (
          await db
            .query("playerDayStatLines")
            .withIndex("by_seasonId_gshlTeamId_playerId_weekId_date", (q) =>
              q.eq("seasonId", seasonId).eq("gshlTeamId", teamId),
            )
            .collect()
        ).flatMap(({ playerId, date }) =>
          date ? [{ teamId, playerId, date }] : [],
        );
      const [saved, ...rows] = await Promise.all([
        db
          .query("rosterTenures")
          .withIndex("by_seasonId_teamId", (q) =>
            q.eq("seasonId", seasonId).eq("teamId", teamId),
          )
          .unique(),
        ...recent.map((week) =>
          db
            .query("playerDayStatLines")
            .withIndex("by_seasonId_weekId_gshlTeamId", (q) =>
              q
                .eq("seasonId", seasonId)
                .eq("weekId", week._id)
                .eq("gshlTeamId", teamId),
            )
            .collect(),
        ),
      ]);
      return [
        ...(saved?.players ?? []).flatMap(({ playerId, runs }) =>
          runDays(clipRuns(runs, progress.through)).map((date) => ({
            teamId,
            playerId,
            date,
          })),
        ),
        ...rows
          .flat()
          .flatMap(({ playerId, date }) =>
            date && date > progress.through ? [{ teamId, playerId, date }] : [],
          ),
      ];
    }),
  );
  return teams.flat();
}
