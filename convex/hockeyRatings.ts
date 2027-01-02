import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { HOCKEY_RATINGS_URL, calculateRating } from "../src/lib/ratings";
import { syncPlayers } from "./lib/storedLists";

const nullableNumber = v.union(v.number(), v.null());

const ratingEntry = v.object({
  nhlPlayerId: v.number(),
  position: v.string(),
  hockeyRating: v.number(),
  hockeyOffense: nullableNumber,
  hockeyDefense: nullableNumber,
  hockeyPowerPlay: nullableNumber,
  hockeyPenaltyKill: nullableNumber,
});

const BATCH_SIZE = 200;

export const applyBatch = internalMutation({
  args: {
    entries: v.array(ratingEntry),
    apply: v.boolean(),
  },
  handler: async (ctx, { entries, apply }) => {
    let matched = 0;
    let updated = 0;
    const changedIds: Id<"players">[] = [];

    for (const entry of entries) {
      const candidates = await ctx.db
        .query("players")
        .withIndex("by_nhlApiId", (q) =>
          q.eq("nhlApiId", String(entry.nhlPlayerId)),
        )
        .collect();
      for (const player of candidates) {
        if (!player.isActive || player.posGroup !== entry.position) continue;
        matched++;
        const unchanged =
          player.hockeyRating === entry.hockeyRating &&
          (player.hockeyOffense ?? null) === entry.hockeyOffense &&
          (player.hockeyDefense ?? null) === entry.hockeyDefense &&
          (player.hockeyPowerPlay ?? null) === entry.hockeyPowerPlay &&
          (player.hockeyPenaltyKill ?? null) === entry.hockeyPenaltyKill;
        if (unchanged) continue;
        updated++;
        if (apply) {
          await ctx.db.patch(player._id, {
            hockeyRating: entry.hockeyRating,
            hockeyOffense: entry.hockeyOffense,
            hockeyDefense: entry.hockeyDefense,
            hockeyPowerPlay: entry.hockeyPowerPlay,
            hockeyPenaltyKill: entry.hockeyPenaltyKill,
          });
          changedIds.push(player._id);
        }
      }
    }

    if (apply && changedIds.length > 0) {
      await syncPlayers(ctx, changedIds);
    }

    return { matched, updated };
  },
});

export const sync = internalAction({
  args: {
    apply: v.optional(v.boolean()),
  },
  handler: async (ctx, { apply }) => {
    const shouldApply = apply !== false;
    const response = await fetch(HOCKEY_RATINGS_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Hockey ratings fetch failed: HTTP ${response.status}`);
    }
    const parsed = calculateRating({
      kind: "hockey-talent",
      feed: (await response.json()) as unknown,
    });
    const entries = parsed.rows.map((row) => ({
      nhlPlayerId: row.nhlPlayerId,
      position: row.position,
      hockeyRating: row.talent.rating,
      hockeyOffense: row.sides?.offense ?? null,
      hockeyDefense: row.sides?.defense ?? null,
      hockeyPowerPlay: row.sides?.powerPlay ?? null,
      hockeyPenaltyKill: row.sides?.penaltyKill ?? null,
    }));

    let matched = 0;
    let updated = 0;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const result: { matched: number; updated: number } =
        await ctx.runMutation(internal.hockeyRatings.applyBatch, {
          entries: entries.slice(i, i + BATCH_SIZE),
          apply: shouldApply,
        });
      matched += result.matched;
      updated += result.updated;
    }

    return {
      apply: shouldApply,
      season: parsed.season,
      through: parsed.through,
      totalRows: entries.length,
      matched,
      updated,
    };
  },
});
