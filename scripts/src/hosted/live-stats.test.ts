import assert from "node:assert/strict";
import test from "node:test";
import { makeFunctionReference } from "convex/server";
import { runtimeSources } from "./build-runtime-sources.mjs";
import { countingCaller } from "./live-stats";
import embedded from "./runtime-sources.json";

void test("hosted scoring scripts match the ranking runtime", () => {
  assert.deepEqual(
    embedded,
    runtimeSources(),
    "Run `npm run hosted:sources` after changing a hosted scoring script.",
  );
});

void test("a comparison counts writes without sending them", async () => {
  const counting = countingCaller({ query: async () => "read" });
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
  assert.deepEqual(counting.changes(), [
    {
      write: "maintenanceScope:upsertAggregateRows teamDayStatLines",
      rows: 3,
    },
  ]);
});
