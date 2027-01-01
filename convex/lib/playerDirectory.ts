import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { PlayerDirectoryEntry } from "../../src/lib/types";
import {
  playerDirectoryFields,
  type PlayerDirectoryRow,
} from "./playerDirectoryFields";
import { pickDefinedFields } from "./publicProjection";

const FIELDS = Object.keys(playerDirectoryFields);

export const directoryRow = (player: Doc<"players">) =>
  ({
    playerId: player._id,
    ...pickDefinedFields(player, FIELDS),
  }) as PlayerDirectoryRow;

export const activePlayers = (ctx: Pick<QueryCtx, "db">) =>
  ctx.db
    .query("players")
    .withIndex("by_isActive", (q) => q.eq("isActive", true))
    .collect();

/** Every active player, from the live table until the directory is built. */
export async function readPlayerDirectory(
  ctx: Pick<QueryCtx, "db">,
): Promise<PlayerDirectoryEntry[]> {
  const built = await ctx.db
    .query("storedLists")
    .withIndex("by_key", (q) => q.eq("key", "playerDirectory"))
    .unique();
  const rows: PlayerDirectoryRow[] = built
    ? await ctx.db.query("playerDirectory").collect()
    : (await activePlayers(ctx)).map(directoryRow);
  return rows.map(
    (row) =>
      ({
        id: row.playerId,
        ...pickDefinedFields(row, FIELDS),
      }) as unknown as PlayerDirectoryEntry,
  );
}
