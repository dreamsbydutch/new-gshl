import type { Doc, Id } from "../_generated/dataModel";
import type {
  DatabaseReader,
  DatabaseWriter,
  MutationCtx,
} from "../_generated/server";
import { makeFunctionReference } from "convex/server";
import { canonicalEqual } from "./canonicalJson";
import { directoryRow } from "./playerDirectory";
import { scheduleAfter, scheduledFunctionsEnabled } from "./scheduling";
import { UFA_PLAYER_FIELDS } from "./ufaCatalogView";

type ListKey = Doc<"storedLists">["key"];

const refreshFreeAgents = makeFunctionReference<
  "mutation",
  { force?: boolean }
>("storedLists:refreshFreeAgents");

/** Ratings arrive in batches, so one refresh covers the whole publication. */
const RATING_DELAY = 15 * 60_000;
/** A queued refresh this overdue was lost, so another may be queued. */
const LOST_AFTER = 60 * 60_000;

/** A list's marker row. Until it exists, screens read the live tables. */
export const storedList = (db: DatabaseReader, key: ListKey) =>
  db
    .query("storedLists")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

export async function saveStoredList(
  db: DatabaseWriter,
  key: ListKey,
  fields: Partial<Pick<Doc<"storedLists">, "seasonId" | "queuedFor">> = {},
) {
  const saved = await storedList(db, key);
  if (!saved) await db.insert("storedLists", { key, ...fields });
  // Screens subscribe to the marker, so leave it alone when nothing changed.
  else if (!canonicalEqual({ ...saved, ...fields }, saved))
    await db.patch(saved._id, fields);
}

/** Make a stored table match the wanted rows, writing only differences. */
export async function replaceStoredRows<
  T extends "playerDirectory" | "freeAgents",
>(
  db: DatabaseWriter,
  table: T,
  wanted: readonly (Omit<Doc<T>, "_id" | "_creationTime"> & {
    playerId: Id<"players">;
  })[],
) {
  const saved = new Map(
    (await db.query(table).collect()).map((row) => [row.playerId, row]),
  );
  let changed = 0;
  for (const row of wanted) {
    const old = saved.get(row.playerId);
    saved.delete(row.playerId);
    if (!old) await db.insert(table, row as never);
    else if (!sameRow(old, row)) await db.replace(old._id, row as never);
    else continue;
    changed += 1;
  }
  for (const old of saved.values()) {
    await db.delete(old._id);
    changed += 1;
  }
  return changed;
}

function sameRow(saved: Record<string, unknown>, row: Record<string, unknown>) {
  return canonicalEqual(
    { ...saved, _id: undefined, _creationTime: undefined },
    row,
  );
}

/** Rebuild the free agent list after a change that can move it. */
export async function queueFreeAgentRefresh(ctx: MutationCtx, delayMs = 0) {
  const list = await storedList(ctx.db, "freeAgents");
  if (!list) return;
  // Nothing would rebuild the list here, so return to the live tables.
  if (!scheduledFunctionsEnabled()) return ctx.db.delete(list._id);
  const now = Date.now();
  const queued = (await storedList(ctx.db, "freeAgentsQueue"))?.queuedFor;
  if (
    queued !== undefined &&
    queued <= now + delayMs &&
    queued > now - LOST_AFTER
  )
    return;
  await saveStoredList(ctx.db, "freeAgentsQueue", { queuedFor: now + delayMs });
  await scheduleAfter(ctx, delayMs, refreshFreeAgents, {});
}

/**
 * Copy changed players into the directory. Call it after the writes, in the
 * same transaction, so a signing or draft pick shows everywhere at once.
 */
export async function syncPlayers(
  ctx: MutationCtx,
  playerIds: Iterable<Id<"players">>,
) {
  if (!(await storedList(ctx.db, "playerDirectory"))) return;
  let marketChanged = false;
  for (const playerId of new Set(playerIds)) {
    const [player, saved] = await Promise.all([
      ctx.db.get(playerId),
      ctx.db
        .query("playerDirectory")
        .withIndex("by_playerId", (q) => q.eq("playerId", playerId))
        .unique(),
    ]);
    const next = player?.isActive ? directoryRow(player) : null;
    if (next ? saved && sameRow(saved, next) : !saved) continue;
    if (!next) await ctx.db.delete(saved!._id);
    else if (saved) await ctx.db.replace(saved._id, next);
    else await ctx.db.insert("playerDirectory", next);
    const before: Record<string, unknown> = saved ?? {};
    const after: Record<string, unknown> = next ?? {};
    marketChanged ||= UFA_PLAYER_FIELDS.some(
      (field) => !canonicalEqual(before[field], after[field]),
    );
  }
  if (marketChanged) await queueFreeAgentRefresh(ctx, RATING_DELAY);
}

/** Keep the lists current after operator writes to any table. */
export async function syncStoredLists(
  ctx: MutationCtx,
  table: string,
  ids: readonly string[],
) {
  if (!ids.length) return;
  if (table === "players") await syncPlayers(ctx, ids as Id<"players">[]);
  if (table === "contracts" || table === "seasons")
    await queueFreeAgentRefresh(ctx);
}

/** Return to the live tables until the next rebuild. */
export async function dropStoredLists(db: DatabaseWriter) {
  for (const key of ["playerDirectory", "freeAgents"] as const) {
    const list = await storedList(db, key);
    if (list) await db.delete(list._id);
  }
}
