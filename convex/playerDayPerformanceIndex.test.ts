import { RATING_PROJECTION_REVISION } from "../src/lib/utils/domain/rating-versions";
import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { completeRestore } from "./playerDayArchive";
import { batch, prepare, refreshGrades } from "./playerDayPerformanceIndex";

type Handler = { _handler: (ctx: unknown, args: unknown) => Promise<unknown> };
const prepareIndex = (prepare as unknown as Handler)._handler;
const buildBatch = (batch as unknown as Handler)._handler;

void test("index preparation is protected and defaults to a dry run", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = "index-test-secret";
  try {
    await assert.rejects(
      prepareIndex({}, { serverSecret: "wrong" }),
      /Unauthorized/,
    );
    const result = await prepareIndex(
      {
        db: {
          query: () => ({
            withIndex: () => ({ unique: () => Promise.resolve(null) }),
          }),
        },
      },
      {
        source: "playerDayStatLines",
        seasonId: "season",
        serverSecret: "index-test-secret",
      },
    );
    assert.deepEqual(result, {
      ready: false,
      indexedRows: 0,
      wouldStart: true,
    });
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("scheduled backfill advances its saved cursor once and marks coverage ready only after the last page", async () => {
  const state = {
    _id: "coverage",
    cursor: null as string | null,
    ready: false,
    indexedRows: 0,
  };
  let pages = 0;
  let writes = 0;
  let schedules = 0;
  const ctx = {
    db: {
      query: (table: string) => ({
        withIndex: () => ({
          unique: () =>
            Promise.resolve(
              table === "playerDayPerformanceCoverage" ? state : null,
            ),
          paginate: ({
            cursor,
            numItems,
          }: {
            cursor: string | null;
            numItems: number;
          }) => {
            assert.equal(numItems, 100);
            assert.equal(cursor, state.cursor);
            pages++;
            return Promise.resolve({
              page: [
                {
                  _id: `source-${pages}`,
                  seasonId: "season",
                  GP: 1,
                  Rating: "9.5",
                  posGroup: "F",
                },
              ],
              continueCursor: `page-${pages}`,
              isDone: pages === 2,
            });
          },
        }),
      }),
      insert: () => {
        writes++;
        return Promise.resolve("projection");
      },
      patch: (_id: string, value: Partial<typeof state>) => {
        Object.assign(state, value);
        return Promise.resolve();
      },
    },
    scheduler: {
      runAfter: () => {
        schedules++;
        return Promise.resolve();
      },
    },
  };
  const args = {
    source: "playerDayStatLines",
    seasonId: "season",
    expectedCursor: null,
  };
  await buildBatch(ctx, args);
  assert.equal(state.ready, false);
  assert.equal(state.cursor, "page-1");
  await buildBatch(ctx, args);
  assert.equal(pages, 1);
  await buildBatch(ctx, { ...args, expectedCursor: "page-1" });
  assert.equal(state.ready, true);
  assert.equal(state.indexedRows, 2);
  assert.equal(writes, 2);
  assert.equal(schedules, 1);
});

void test("grade refresh changes only indexed Rating and defaults to dry run", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = "index-test-secret";
  try {
    const refresh = (refreshGrades as unknown as Handler)._handler;
    const day = {
      seasonId: "season",
      GP: 1,
      Rating: -3,
      performanceRating: 1.1,
      performanceRatingVersion: "gshl-day-v1",
    };
    const index = {
      _id: "index",
      source: "playerDayStatLines",
      seasonId: "season",
      scores: { Rating: -3, GP: 1 },
    };
    const db = {
      get: () => Promise.resolve(day),
      query: () => ({
        withIndex: () => ({ unique: () => Promise.resolve(index) }),
      }),
      patch: (id: string, patch: Partial<typeof index>) => {
        assert.equal(id, "index");
        Object.assign(index, patch);
        return Promise.resolve();
      },
    };
    const args = {
      serverSecret: "index-test-secret",
      seasonId: "season",
      ids: ["day"],
    };
    await assert.rejects(
      refresh({ db }, { ...args, serverSecret: "wrong" }),
      /Unauthorized/,
    );
    await assert.rejects(
      refresh({ db }, { ...args, seasonId: "other" }),
      /scope/,
    );
    assert.deepEqual(await refresh({ db }, args), { checked: 1, changed: 1 });
    assert.equal(index.scores.Rating, -3);
    await refresh({ db }, { ...args, apply: true });
    assert.deepEqual(index.scores, { Rating: 1.1, GP: 1 });
    assert.equal(day.Rating, -3);
    assert.deepEqual(await refresh({ db }, args), { checked: 1, changed: 0 });
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("rebuild and archive restore regrade every row and prune orphans", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = "index-test-secret";
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const source = "playerDayStatLines";
    const scope = { source, seasonId: "season" };
    for (const restore of [false, true]) {
      const f = mutationFixture();
      f.put("seasons", "season", {});
      f.put("seasonDataArchives", "archive", {
        seasonId: "season",
        status: "archived",
        sourceChecksum: "sum",
      });
      f.put("playerDayPerformanceCoverage", "coverage", {
        ...scope,
        projectionRevision: RATING_PROJECTION_REVISION,
        ready: true,
        indexedRows: 1,
        cursor: "old",
      });
      for (let i = 0; i < 101; i++)
        f.put(source, `day-${i}`, {
          seasonId: "season",
          GP: 1,
          Rating: 8,
          ratingAppearances: 1,
          ratingVersion: "gshl-category-impact-v3-market-v1",
        });
      for (const sourceId of ["day-0", "gone"])
        f.put("playerDayPerformanceIndex", `index-${sourceId}`, {
          ...scope,
          sourceId,
          position: "skater",
          date: null,
          scores: { GP: 1, Rating: 8 },
        });
      if (restore)
        await invokeMutation(completeRestore, f.ctx, {
          serverSecret,
          seasonId: "season",
          sourceChecksum: "sum",
        });
      else {
        // Previewing an index from an earlier projection requests a full rescan.
        const coverage = f.get("coverage")!;
        coverage.projectionRevision = RATING_PROJECTION_REVISION - 1;
        const preview = await invokeMutation(prepare, f.ctx, {
          ...scope,
          serverSecret,
        });
        assert.equal(preview.wouldStart, true);
        assert.equal(preview.ready, false);
        coverage.projectionRevision = RATING_PROJECTION_REVISION;
        // An ordinary prepare leaves a ready index alone.
        await invokeMutation(prepare, f.ctx, {
          ...scope,
          serverSecret,
          apply: true,
        });
        assert.equal(f.scheduled.length, 0);
        await invokeMutation(prepare, f.ctx, {
          ...scope,
          serverSecret,
          apply: true,
          rebuild: true,
        });
      }
      assert.equal(f.get("coverage")?.ready, false);
      // Each batch can append the next one while this loop runs.
      for (const { args } of f.scheduled)
        await invokeMutation(batch, f.ctx, args);
      assert.equal(f.get("coverage")?.ready, true);
      assert.equal(f.get("coverage")?.prune, undefined);
      assert.equal(f.get("coverage")?.indexedRows, 101);
      const index = f.rows("playerDayPerformanceIndex");
      assert.equal(index.length, 101);
      assert.ok(
        index.every(
          (row) =>
            row.sourceId !== "gone" &&
            (row.scores as { Rating: number }).Rating === 90,
        ),
      );
    }
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});
