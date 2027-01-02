import type { QueryCtx } from "../_generated/server";

/** The league's single Yahoo connection row. */
export const leagueConnection = (ctx: Pick<QueryCtx, "db">) =>
  ctx.db
    .query("yahooConnections")
    .withIndex("by_key", (q) => q.eq("key", "league"))
    .unique();
