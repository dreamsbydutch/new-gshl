import type { DatabaseWriter, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { toNullableNumber } from "../../src/lib/utils/core/data";

function savedRatings(db: QueryCtx["db"], seasonId: Id<"seasons">) {
  return db
    .query("nhlSeasonRatings")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .unique();
}

const compact = (row: Doc<"playerNhlStatLines">) => ({
  playerId: row.playerId,
  posGroup: row.posGroup,
  nhlTeam: row.nhlTeam,
  GP: toNullableNumber(row.GP),
  seasonRating: toNullableNumber(row.seasonRating),
  overallRating: toNullableNumber(row.overallRating),
});

/** Published grades, or the season's stat lines until it is published. */
export async function readSeasonRatings(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
): Promise<Doc<"nhlSeasonRatings">["rows"]> {
  const saved = await savedRatings(db, seasonId);
  if (saved) return saved.rows;
  const rows = await db
    .query("playerNhlStatLines")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .take(3001);
  if (rows.length > 3000) throw Error("Season exceeds comparison capacity");
  return rows.map(compact);
}

export async function publishSeasonRatings(
  db: DatabaseWriter,
  seasonId: Id<"seasons">,
  lines: Doc<"playerNhlStatLines">[],
) {
  const saved = await savedRatings(db, seasonId);
  const rows = lines.map(compact);
  if (saved) {
    if (JSON.stringify(saved.rows) !== JSON.stringify(rows))
      await db.patch(saved._id, { rows });
  } else if (rows.length)
    await db.insert("nhlSeasonRatings", { seasonId, rows });
  return rows;
}

/** A changed stat line withdraws the publication until the next one. */
export async function withdrawSeasonRatings(
  db: DatabaseWriter,
  seasonId: Id<"seasons">,
) {
  const saved = await savedRatings(db, seasonId);
  if (saved) await db.delete(saved._id);
}
