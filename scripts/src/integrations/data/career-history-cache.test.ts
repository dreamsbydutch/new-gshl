import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedCareerHistory } from "./career-history-cache";

test("career cache reuses stable tables and rejects mid-read revisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "gshl-career-"));
  try {
    let splits = 0;
    const calls: string[] = [];
    const load = (drift = false) =>
      cachedCareerHistory(
        ["old"],
        async (model) => {
          calls.push(model);
          if (drift) splits++;
          return [{ seasonId: "old", updatedAt: new Date(1) }];
        },
        async () => [{ seasonId: "old", splits, totals: 0 }],
        root,
      );
    const first = await load();
    assert.deepEqual(await load(), first);
    assert.equal(calls.length, 2);
    splits++;
    await load();
    assert.deepEqual(calls.slice(2), ["PlayerSplitStatLine"]);
    splits++;
    await assert.rejects(load(true), /source changed/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
