import type { DatabaseWriter, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { voidTenure } from "./rosterTenures";
import type { Source } from "./types/activityDays";

export function activityDay(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  date: string,
) {
  return db
    .query("activityDays")
    .withIndex("by_season_date", (q) =>
      q.eq("seasonId", seasonId).eq("date", date),
    )
    .unique();
}
export async function invalidateDay(
  db: DatabaseWriter,
  table: string,
  before?: Source,
  after?: Source,
) {
  if (table !== "playerDayStatLines") return;
  const sameRoster =
    before &&
    after &&
    ["seasonId", "date", "playerId", "gshlTeamId"].every(
      (k) => before[k] === after[k],
    );
  if (sameRoster && Number(before.ADD) > 0 === Number(after.ADD) > 0) return;
  for (const row of [before, after]) {
    if (!row?.seasonId || typeof row.date !== "string") continue;
    const found = await activityDay(
      db,
      row.seasonId as Id<"seasons">,
      row.date,
    );
    if (found) await db.delete(found._id);
    if (!sameRoster)
      await voidTenure(db, row.seasonId as Id<"seasons">, row.date);
    if (before?.seasonId === after?.seasonId && before?.date === after?.date)
      break;
  }
}

export function activityInput(row: Doc<"playerDayStatLines">) {
  return {
    id: row._id,
    playerId: row.playerId,
    gshlTeamId: row.gshlTeamId,
    add: Number(row.ADD) > 0,
  };
}

export async function activityRoster(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  start: string,
  end: string,
) {
  const dates: string[] = [];
  for (let day = Date.parse(end); day >= Date.parse(start); day -= 86400000) {
    if (dates.length >= 40)
      throw Error("Activity exceeds its supported date scope");
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  const pages = await Promise.all(
    dates.map(async (date) => {
      const saved = await activityDay(db, seasonId, date);
      const rows =
        saved?.rows ??
        (
          await db
            .query("playerDayStatLines")
            .withIndex("by_seasonId_date", (q) =>
              q.eq("seasonId", seasonId).eq("date", date),
            )
            .order("desc")
            .take(2001)
        ).map(activityInput);
      if (rows.length >= 2001)
        throw Error("Activity day exceeds its supported scope");
      return rows.map((row) => ({
        _id: row.id,
        date,
        playerId: row.playerId,
        gshlTeamId: row.gshlTeamId,
        ADD: row.add ? 1 : 0,
      }));
    }),
  );
  return pages.flat();
}
