import assert from "node:assert/strict";
import test from "node:test";
import { ConvexHttpClient } from "convex/browser";
import { getFunctionName } from "convex/server";
import { env } from "../../env";
import { fetchDailyPlayers, fetchModel } from "./convex-store";

test("full player reads follow bounded cursors and hydrate every page", async (t) => {
  const previous = { ...env };
  t.after(() => {
    Object.assign(env, previous);
  });
  Object.assign(env, {
    GSHL_CONVEX_TARGET: "production",
    CONVEX_PROD_URL: "https://example.convex.cloud",
    CONVEX_SERVER_SECRET: "fixture",
  });
  const cursors: unknown[] = [];
  t.mock.method(
    ConvexHttpClient.prototype,
    "query",
    async (
      ref: Parameters<ConvexHttpClient["query"]>[0],
      args: Record<string, unknown>,
    ) => {
      assert.equal(getFunctionName(ref), "data:listPage");
      assert.equal(args.table, "players");
      assert.equal(args.limit, 50);
      cursors.push(args.cursor);
      return {
        items: [{ id: String(cursors.length), updatedAt: 100 }],
        hasMore: !args.cursor,
        nextCursor: args.cursor ? null : "next",
      };
    },
  );
  const result = await fetchModel("Player");
  assert.deepEqual(cursors, [undefined, "next"]);
  assert.deepEqual(result, [
    { id: "1", updatedAt: new Date(100) },
    { id: "2", updatedAt: new Date(100) },
  ]);
});

test("daily scope preserves ambiguous IDs and only searches unlinked players on misses", async (t) => {
  const previous = { ...env };
  t.after(() => {
    Object.assign(env, previous);
  });
  Object.assign(env, {
    GSHL_CONVEX_TARGET: "production",
    CONVEX_PROD_URL: "https://example.convex.cloud",
    CONVEX_SERVER_SECRET: "fixture",
  });
  let fallback = 0;
  t.mock.method(
    ConvexHttpClient.prototype,
    "query",
    async (
      ref: Parameters<ConvexHttpClient["query"]>[0],
      args: { playerIds: string[]; nhlIds: string[] },
    ) => {
      if (getFunctionName(ref) === "maintenanceScope:unlinkedDailyPlayers") {
        fallback++;
        return { items: [{ id: "unlinked" }], nextCursor: null };
      }
      assert.ok(args.playerIds.length + args.nhlIds.length <= 100);
      return args.playerIds.length
        ? args.playerIds.map((id) => ({ id }))
        : args.nhlIds.includes("1")
          ? [
              { id: "a", nhlApiId: "1" },
              { id: "b", nhlApiId: "1" },
            ]
          : [];
    },
  );
  assert.deepEqual(
    (await fetchDailyPlayers(["a", "a"], ["1"])).map((p) => p.id),
    ["a", "b"],
  );
  assert.equal(fallback, 0);
  assert.equal(
    (
      await fetchDailyPlayers(
        Array.from({ length: 101 }, (_, i) => String(i)),
        ["2"],
      )
    ).length,
    102,
  );
  assert.equal(fallback, 1);
});
