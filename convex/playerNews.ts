import { v } from "convex/values";
import { internalAction, internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { playerNameKey } from "../src/lib/utils/domain/player-name";
import { parseRotowireNews } from "../src/lib/utils/features/rotowire-news";
import { fetchFeed } from "../src/lib/utils/core/http";

const FEED_URL = "https://www.rotowire.com/rss/news.php?sport=NHL";
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PRUNE_BATCH = 50;

export const store = internalMutation({
  args: {
    items: v.array(
      v.object({
        sourceId: v.string(),
        nameKey: v.string(),
        headline: v.string(),
        url: v.string(),
        publishedAt: v.number(),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    const cutoff = Date.now() - RETENTION_MS;
    let added = 0;
    for (const item of items) {
      if (item.publishedAt <= cutoff) continue;
      const existing = await ctx.db
        .query("playerNews")
        .withIndex("by_sourceId", (q) => q.eq("sourceId", item.sourceId))
        .first();
      if (existing) continue;
      await ctx.db.insert("playerNews", item);
      added += 1;
    }
    const expired = await ctx.db
      .query("playerNews")
      .withIndex("by_publishedAt", (q) => q.lte("publishedAt", cutoff))
      .take(PRUNE_BATCH);
    for (const row of expired) await ctx.db.delete(row._id);
    return { added, pruned: expired.length };
  },
});

export const sync = internalAction({
  args: {},
  handler: async (ctx): Promise<{ added: number; pruned: number }> => {
    const response = await fetchFeed(FEED_URL, {
      headers: { accept: "application/rss+xml, application/xml" },
      timeoutMs: 15_000,
      attempts: 2,
      label: "RotoWire feed",
    });
    const items = parseRotowireNews(await response.text());
    return ctx.runMutation(internal.playerNews.store, { items });
  },
});

export const recent = query({
  args: { playerId: v.id("players") },
  handler: async (ctx, { playerId }) => {
    const player = await ctx.db.get(playerId);
    if (!player?.fullName) return [];
    // The feed identifies players by name only; show nothing for shared names.
    const namesakes = await ctx.db
      .query("players")
      .withIndex("by_fullName", (q) => q.eq("fullName", player.fullName))
      .take(2);
    if (namesakes.length > 1) return [];
    const rows = await ctx.db
      .query("playerNews")
      .withIndex("by_nameKey_publishedAt", (q) =>
        q.eq("nameKey", playerNameKey(player.fullName)),
      )
      .order("desc")
      .take(5);
    return rows.map(({ _id, headline, url, publishedAt }) => ({
      id: _id,
      headline,
      url,
      publishedAt,
    }));
  },
});
