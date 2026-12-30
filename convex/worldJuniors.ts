import { nextJuniorCheck } from "../src/lib/utils/features/world-junior-schedule";
import { v } from "convex/values";
import { internalAction, internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { scheduleAt, scheduledFunctionsEnabled } from "./lib/scheduling";
import { juniorFinals, juniorsFeed, newFinals } from "./lib/worldJuniors";

// Only return finals missing from the viewer's initial archive.
export const latest = query({
  args: { after: v.number() },
  handler: async (ctx, { after }) => {
    const identity = await ctx.auth.getUserIdentity();
    const id = identity && ctx.db.normalizeId("authUsers", identity.subject);
    if (!id || (await ctx.db.get(id))?.status !== "active") return [];
    const games = await ctx.db
      .query("intlGames")
      .withIndex("by_competition_year", (q) =>
        q
          .eq("competition", "world-juniors")
          .eq("year", 2027)
          .gt("sourceRow", Math.max(1468, after)),
      )
      .take(29);
    return games.map(({ _id, year, phase, teamA, teamB, sourceRow, ot }) => ({
      id: _id,
      year,
      phase,
      teamA,
      teamB,
      sourceRow,
      ot,
      note: null,
    }));
  },
});

export const record = internalMutation({
  args: { finals: v.string(), apply: v.boolean() },
  handler: async (ctx, { finals, apply }) => {
    const incoming = JSON.parse(finals) as ReturnType<typeof juniorFinals>;
    const existing = await ctx.db
      .query("intlGames")
      .withIndex("by_competition_year", (q) =>
        q.eq("competition", "world-juniors").eq("year", 2027),
      )
      .take(30);
    const additions = newFinals(existing, incoming);
    if (existing.length + additions.length > 29)
      throw Error("Too many World Juniors games");
    if (apply)
      for (const game of additions) await ctx.db.insert("intlGames", game);
    return {
      apply,
      existing: existing.length,
      finals: incoming.length,
      added: additions.map((g) => [
        g.sourceRow,
        g.teamA.team,
        g.teamA.score,
        g.teamB.score,
        g.teamB.team,
        g.ot,
      ]),
    };
  },
});

async function fetchFinals() {
  const response = await fetch(juniorsFeed, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw Error("World Juniors feed HTTP " + response.status);
  const text = await response.text();
  if (text.length > 600000) throw Error("Oversize World Juniors feed");
  return juniorFinals(JSON.parse(text));
}
export const sync = internalAction({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, { apply }): Promise<unknown> =>
    ctx.runMutation(internal.worldJuniors.record, {
      finals: JSON.stringify(await fetchFinals()),
      apply: apply === true,
    }),
});

export const tick = internalAction({
  args: { finished: v.array(v.number()) },
  handler: async (ctx, { finished }): Promise<void> => {
    if (
      process.env.GSHL_AUTOMATION_ENABLED !== "true" ||
      !scheduledFunctionsEnabled()
    )
      return;
    const now = Date.now();
    try {
      if (nextJuniorCheck(now, finished) !== now) return;
      const fresh = (await fetchFinals()).filter(
        (g) => !finished.includes(g.sourceRow),
      );
      if (fresh.length) {
        await ctx.runMutation(internal.worldJuniors.record, {
          finals: JSON.stringify(fresh),
          apply: true,
        });
        finished = [...finished, ...fresh.map((g) => g.sourceRow)];
      }
    } finally {
      const next = nextJuniorCheck(Date.now(), finished, true);
      if (next !== null)
        await ctx.scheduler.runAt(next, internal.worldJuniors.tick, {
          finished,
        });
    }
  },
});

export const start = internalMutation({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, { apply }): Promise<string> => {
    if (
      process.env.GSHL_AUTOMATION_ENABLED !== "true" ||
      !scheduledFunctionsEnabled()
    )
      throw Error("Scheduling disabled");
    const pending = await ctx.db.system
      .query("_scheduled_functions")
      .filter((q) =>
        q.and(
          q.eq(q.field("name"), "worldJuniors.js:tick"),
          q.or(
            q.eq(q.field("state.kind"), "pending"),
            q.eq(q.field("state.kind"), "inProgress"),
          ),
        ),
      )
      .first();
    if (pending) return "Already scheduled";
    const now = Date.now();
    const finished = (
      await ctx.db
        .query("intlGames")
        .withIndex("by_competition_year", (q) =>
          q.eq("competition", "world-juniors").eq("year", 2027),
        )
        .take(29)
    ).map((g) => g.sourceRow);
    const next = nextJuniorCheck(now, finished);
    if (next === null) return "Tournament ended";
    if (apply)
      await scheduleAt(ctx, next, internal.worldJuniors.tick, { finished });
    return (
      (apply ? "Scheduled " : "Would schedule ") + new Date(next).toISOString()
    );
  },
});
