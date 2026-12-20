import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { patchRowsById } from "./maintenanceScope";

void test("split backfill can only fill a missing roster date", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const secret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = secret;
  try {
    const fixture = mutationFixture();
    const table = "playerSplitStatLines";
    fixture.put(table, "split", { days: 18, legacyId: "old" });
    const patch = (data: Record<string, unknown>, serverSecret = secret) =>
      invokeMutation(patchRowsById, fixture.ctx, {
        table,
        serverSecret,
        rows: [{ id: "split", data }],
      });
    const lastRosterDate = "2025-03-02";
    await assert.rejects(
      patch({ lastRosterDate }, crypto.randomUUID()),
      /Unauthorized/,
    );
    await assert.rejects(patch({ lastRosterDate, days: 2 }), /Only missing/);
    await assert.rejects(patch({ lastRosterDate: "March" }), /Only missing/);
    const before = fixture.get("split");
    assert.deepEqual(await patch({ lastRosterDate }), { updated: 1 });
    assert.deepEqual(fixture.get("split"), { ...before, lastRosterDate });
    await assert.rejects(
      patch({ lastRosterDate: "2025-03-03" }),
      /Only missing/,
    );
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});
