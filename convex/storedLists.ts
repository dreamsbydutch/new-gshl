import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { internalMutation } from "./_generated/server";
import { computeFreeAgents } from "./lib/freeAgentList";
import { activePlayers, directoryRow } from "./lib/playerDirectory";
import { scheduleAfter } from "./lib/scheduling";
import {
  replaceStoredRows,
  saveStoredList,
  storedList,
} from "./lib/storedLists";
import { loadUfaSeasons } from "./lib/ufaCatalog";

const freeAgentRefresh = makeFunctionReference<"mutation", { force?: boolean }>(
  "storedLists:refreshFreeAgents",
);

/**
 * Build both lists from the live tables. Player, contract and rating changes
 * keep them current, so this only corrects writes that bypass those paths,
 * such as a dashboard edit or a data import.
 */
export const refresh = internalMutation({
  args: {},
  handler: async (ctx) => {
    const players = await activePlayers(ctx);
    const changed = await replaceStoredRows(
      ctx.db,
      "playerDirectory",
      players.map(directoryRow),
    );
    await saveStoredList(ctx.db, "playerDirectory");
    await scheduleAfter(ctx, 0, freeAgentRefresh, { force: true });
    return { players: players.length, changed };
  },
});

/** Runs when queued by a change. A newer refresh may already have covered it. */
export const refreshFreeAgents = internalMutation({
  args: { force: v.optional(v.boolean()) },
  handler: async (ctx, { force }) => {
    const queue = await storedList(ctx.db, "freeAgentsQueue");
    if (!force && queue?.queuedFor === undefined) return null;
    const seasons = await loadUfaSeasons(ctx.db);
    const rows = await computeFreeAgents(ctx.db, seasons);
    const changed = await replaceStoredRows(ctx.db, "freeAgents", rows);
    await saveStoredList(ctx.db, "freeAgents", {
      seasonId: seasons.signingSeason?._id,
    });
    if (queue) await ctx.db.patch(queue._id, { queuedFor: undefined });
    return { players: rows.length, changed };
  },
});
