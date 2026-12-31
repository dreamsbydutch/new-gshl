import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { recent, store } from "./playerNews";

const item = (sourceId: string, publishedAt: number) => ({
  sourceId,
  nameKey: "timstutzle",
  headline: `Note ${sourceId}`,
  url: "https://www.rotowire.com/hockey/player/tim-stutzle-1",
  publishedAt,
});

void test("stores each item once and prunes expired news", async () => {
  const f = mutationFixture();
  const now = Date.now();
  f.put("playerNews", "old", item("old", now - 31 * 24 * 60 * 60 * 1000));
  const items = [item("a", now - 2000), item("b", now - 1000)];
  assert.deepEqual(await invokeMutation(store, f.ctx, { items }), {
    added: 2,
    pruned: 1,
  });
  assert.deepEqual(await invokeMutation(store, f.ctx, { items }), {
    added: 0,
    pruned: 0,
  });
  assert.equal(f.rows("playerNews").length, 2);
});

void test("returns newest news by name and withholds it for namesakes", async () => {
  const f = mutationFixture();
  const now = Date.now();
  f.put("players", "p1", { fullName: "Tim Stützle" });
  f.put("playerNews", "a", item("a", now - 2000));
  f.put("playerNews", "b", item("b", now - 1000));
  const news = await invokeMutation(recent, f.ctx, { playerId: "p1" });
  assert.deepEqual(
    news.map((row) => row.headline),
    ["Note b", "Note a"],
  );
  f.put("players", "p2", { fullName: "Tim Stützle" });
  assert.deepEqual(await invokeMutation(recent, f.ctx, { playerId: "p1" }), []);
});
