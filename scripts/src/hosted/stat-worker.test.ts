import assert from "node:assert/strict";
import test from "node:test";
import { makeFunctionReference } from "convex/server";
import { runtimeSources } from "./build-runtime-sources.mjs";
import { countingCaller } from "./stat-worker";
import embedded from "./runtime-sources.json";

void test("hosted scoring scripts match the ranking runtime", () => {
  assert.deepEqual(
    embedded,
    runtimeSources(),
    "Run `npm run hosted:sources` after changing a hosted scoring script.",
  );
});

void test("practice counts writes without sending them", async () => {
  const sent: unknown[] = [];
  const counting = countingCaller({
    query: async () => "read",
    mutation: async (_: unknown, args: unknown) => void sent.push(args),
  });
  const { query, mutation } = counting.caller;
  assert.equal(
    await query(makeFunctionReference<"query">("data:list")),
    "read",
  );
  const upsert = makeFunctionReference<"mutation">(
    "maintenanceScope:upsertAggregateRows",
  );
  for (const rows of [[{}, {}], [{}]])
    await mutation(upsert, { table: "teamDayStatLines", rows });
  await mutation(upsert, { rows: [], apply: false });
  assert.deepEqual(sent, [{ rows: [], apply: false }]);
  assert.deepEqual(counting.changes(), [
    {
      write: "maintenanceScope:upsertAggregateRows teamDayStatLines",
      rows: 3,
    },
  ]);
});
