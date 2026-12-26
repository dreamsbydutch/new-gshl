import assert from "node:assert/strict";
import test from "node:test";
import { accept, cancel, decline, propose } from "../convex/tradeProposals";
import { record } from "../convex/trades";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";

void test("Yahoo handles trades even for direct calls from stale clients", async () => {
  const { ctx } = mutationFixture();
  await assert.rejects(invokeMutation(propose, ctx, {}), /Yahoo Fantasy/);
  await assert.rejects(invokeMutation(accept, ctx, {}), /Yahoo Fantasy/);
  await assert.rejects(invokeMutation(decline, ctx, {}), /Yahoo Fantasy/);
  await assert.rejects(invokeMutation(cancel, ctx, {}), /Yahoo Fantasy/);
  await assert.rejects(invokeMutation(record, ctx, {}), /Yahoo Fantasy/);
});
