import assert from "node:assert/strict";
import test from "node:test";
import { updateById, updatePlayerDays, upsertByCompositeKey } from "./data";
import { upsertAggregateRows } from "./maintenanceScope";
import {
  MARKET_RATING_VERSION,
  PLAYER_DAY_GRADE_VERSION,
} from "../src/lib/utils/domain/gshl-performance-rating";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";

// The operator package has its own environment types, so load it at runtime.
const adapterPath = "../scripts/src/integrations/data/convex-store";
type Adapter = {
  compactRatedRecord: (
    model: string,
    row: Record<string, unknown>,
  ) => Record<string, unknown>;
};

void test("daily stat batches keep calibrated grades and reject stale or finalized days", async () => {
  const f = mutationFixture();
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    f.put("weeks", "week", {});
    f.put("playerDayStatLines", "day", {
      seasonId: "season",
      weekId: "week",
      date: "2027-01-10",
      posGroup: "F",
      GP: 1,
      G: 0,
      updatedAt: 1000,
      Rating: 0,
      ratingAppearances: 1,
      ratingVersion: MARKET_RATING_VERSION,
    });
    const entry = {
      id: "day",
      expected: structuredClone(f.get("day")!),
      data: {
        G: 1,
        Rating: 3,
        ratingAppearances: 1,
        ratingVersion: MARKET_RATING_VERSION,
        performanceRating: 76,
        performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
        updatedAt: new Date(2000).toISOString(),
      },
    };
    const write = () =>
      invokeMutation(updatePlayerDays, f.ctx, {
        serverSecret,
        rows: [entry],
      });
    await write();
    assert.equal(f.get("day")?.performanceRating, 76);
    assert.equal(f.rows("playerDayPerformanceIndex").length, 1);
    await assert.rejects(write, /changed during refresh/);
    entry.expected = f.get("day")!;
    f.put("weeks", "week", { weeklyRefreshCompletedAt: 3000 });
    await assert.rejects(write, /finalized or missing/);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("operator writes move a grade and its version together", async () => {
  const { compactRatedRecord } = (await import(adapterPath)) as Adapter;
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const week = {
      seasonId: "season",
      gshlTeamId: "team",
      playerId: "player",
      weekId: "week",
      posGroup: "F",
      Rating: 8,
      ratingAppearances: 3,
      ratingVersion: MARKET_RATING_VERSION,
    };
    const cases = [
      {
        table: "playerWeekStatLines",
        model: "PlayerWeekStatLine",
        row: week,
        version: "gshl-position-v1",
        changed: { Rating: 13 },
      },
      {
        table: "playerDayStatLines",
        model: "PlayerDayStatLine",
        row: {
          ...week,
          ratingAppearances: 1,
          GP: "1",
          G: "1",
          date: "2027-01-10",
        },
        version: PLAYER_DAY_GRADE_VERSION,
        changed: { G: 2 },
      },
    ] as const;
    for (const { table, model, row, version, changed } of cases)
      for (const path of ["aggregate", "id", "key"]) {
        const f = mutationFixture();
        f.put(table, "line", {
          ...row,
          performanceRating: 76.1,
          performanceRatingVersion: version,
        });
        const write = async (values: Record<string, unknown>) => {
          const data = compactRatedRecord(model, { ...row, ...values });
          // Simulate a legacy client even after operator compaction.
          data.performanceValue = -99;
          if (path === "aggregate")
            await invokeMutation(upsertAggregateRows, f.ctx, {
              serverSecret,
              table,
              rows: [data],
            });
          else if (path === "id")
            await invokeMutation(updateById, f.ctx, {
              serverSecret,
              table,
              id: "line",
              data,
            });
          else
            await invokeMutation(upsertByCompositeKey, f.ctx, {
              serverSecret,
              table,
              keyColumns: ["seasonId", "playerId", "weekId"],
              rows: [data],
            });
          const saved = f.get("line");
          assert.equal(saved?.performanceValue, undefined);
          return [saved?.performanceRating, saved?.performanceRatingVersion];
        };
        // Unchanged source without a grade, even with a synthesized one.
        assert.deepEqual(await write({}), [76.1, version]);
        assert.deepEqual(
          await write({
            performanceRating: 90,
            performanceRatingVersion: MARKET_RATING_VERSION,
          }),
          [76.1, version],
        );
        // A fresh calibrated pair replaces both fields.
        assert.deepEqual(
          await write({
            performanceRating: 64,
            performanceRatingVersion: version,
          }),
          [64, version],
        );
        // A changed source without one falls back to the generic pair.
        assert.deepEqual(await write(changed), [90, MARKET_RATING_VERSION]);
      }
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("adapters and Convex writes reject the same unregistered versions", async () => {
  const { compactRatedRecord } = (await import(adapterPath)) as Adapter;
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const f = mutationFixture();
    const table = "playerWeekStatLines";
    f.put(table, "line", { seasonId: "season", Rating: 1 });
    const before = f.get("line");
    const snapshot = structuredClone(before);
    for (const row of [
      { Rating: 8, ratingVersion: "gshl-category-impact-v3-market-v9" },
      { Rating: 8, ratingVersion: "gshl-category-impact-v3-market-playoff-v1" },
      { performanceRating: 80, performanceRatingVersion: "gshl-day-v1" },
    ]) {
      assert.throws(
        () => compactRatedRecord("PlayerWeekStatLine", row),
        /Unsupported/,
      );
      const keyed = { seasonId: "season", ...row };
      for (const write of [
        invokeMutation(upsertAggregateRows, f.ctx, {
          serverSecret,
          table,
          rows: [keyed],
        }),
        invokeMutation(updateById, f.ctx, {
          serverSecret,
          table,
          id: "line",
          data: row,
        }),
        invokeMutation(upsertByCompositeKey, f.ctx, {
          serverSecret,
          table,
          keyColumns: ["seasonId"],
          rows: [keyed],
        }),
      ])
        await assert.rejects(write, /Unsupported/);
    }
    assert.deepEqual(f.get("line"), snapshot);
    assert.equal(f.rows(table).length, 1);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});
