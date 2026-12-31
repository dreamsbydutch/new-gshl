import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readHistoricalSeason } from "./historical-season-cache";

test("historical cache requires live digest confirmation and refreshes corrected rows", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gshl-history-"));
  const scope = ["deployment", "table", "season"];
  const known: (string | undefined)[] = [];
  let rows = [{ GP: 12 }];
  const read = async (digest?: string) => {
    known.push(digest);
    const payload = JSON.stringify(rows);
    const current = createHash("sha256").update(payload).digest("hex");
    return { digest: current, ...(current === digest ? {} : { payload }) };
  };
  try {
    assert.deepEqual(await readHistoricalSeason(scope, read, dir), rows);
    assert.deepEqual(await readHistoricalSeason(scope, read, dir), rows);
    rows = [{ GP: 13 }];
    assert.deepEqual(await readHistoricalSeason(scope, read, dir), rows);
    assert.deepEqual(await readHistoricalSeason(scope, read, dir), rows);
    assert.equal(known[0], undefined);
    assert.equal(known[1], known[2]);
    assert.notEqual(known[2], known[3]);
    await assert.rejects(
      readHistoricalSeason(
        scope,
        async () => {
          throw Error("offline");
        },
        dir,
      ),
      /offline/,
    );
    assert.equal(
      await readHistoricalSeason(scope, async () => ({ oversized: true }), dir),
      null,
    );
  } finally {
    for (const name of await readdir(dir)) await rm(join(dir, name));
    await rmdir(dir);
  }
});
