import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { scheduleAfter } from "./lib/scheduling";
import { requireServerSecret } from "./lib/auth";
import { browserEvent } from "../src/lib/utils/features/traffic-diagnostics";

const day = 86400000;

export const record = mutation({
  args: { serverSecret: v.string(), event: v.any() },
  handler: async (ctx, { serverSecret, event }) => {
    requireServerSecret(serverSecret);
    const data = browserEvent.parse(event);
    const at = Date.now();
    const recent = await ctx.db
      .query("trafficEvents")
      .withIndex("by_at", (q) => q.gte("at", at - 60000))
      .take(120);
    if (recent.length >= 120) return false;
    if ("category" in data)
      await ctx.db.insert("trafficEvents", { kind: "issue", at, issue: data });
    else
      await ctx.db.insert("trafficEvents", {
        kind: "sample",
        at,
        sample: data,
      });
    return true;
  },
});

export const failures = mutation({
  args: {
    serverSecret: v.string(),
    issues: v.array(
      v.object({
        at: v.number(),
        page: v.string(),
        category: v.string(),
        operation: v.optional(v.string()),
        requestId: v.optional(v.string()),
        frames: v.array(v.string()),
      }),
    ),
  },
  handler: async (ctx, { serverSecret, issues }) => {
    requireServerSecret(serverSecret);
    if (issues.length > 100) throw new Error("Too many failures");
    for (const { at, ...issue } of issues)
      await ctx.db.insert("trafficEvents", { kind: "issue", at, issue });
  },
});

export const report = query({
  args: { serverSecret: v.string(), start: v.number(), end: v.number() },
  handler: async (ctx, { serverSecret, start, end }) => {
    requireServerSecret(serverSecret);
    if (end - start > 30 * day || start > end)
      throw new Error("Invalid reporting period");
    const recent = (kind: "sample" | "issue", limit: number) =>
      ctx.db
        .query("trafficEvents")
        .withIndex("by_kind_at", (q) =>
          q.eq("kind", kind).gte("at", start).lt("at", end),
        )
        .order("desc")
        .take(limit + 1);
    const [samples, issues] = await Promise.all([
      recent("sample", 2000),
      recent("issue", 500),
    ]);
    return {
      limited: samples.length > 2000 || issues.length > 500,
      samples: samples
        .slice(0, 2000)
        .flatMap((row) => (row.sample ? [row.sample] : [])),
      issues: issues
        .slice(0, 500)
        .flatMap((row) => (row.issue ? [{ at: row.at, ...row.issue }] : [])),
    };
  },
});

export const expire = internalMutation({
  args: {},
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("trafficEvents")
      .withIndex("by_at", (q) => q.lt("at", Date.now() - 30 * day))
      .take(500);
    await Promise.all(expired.map((row) => ctx.db.delete(row._id)));
    if (expired.length === 500)
      await scheduleAfter(ctx, 0, internal.traffic.expire, {});
  },
});
