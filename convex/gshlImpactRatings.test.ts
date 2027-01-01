import { updateById, upsertByCompositeKey } from "./data";
import assert from "node:assert/strict";
import test from "node:test";
import { marketVersion } from "../src/lib/utils/domain/rating-versions";
import { upsertAggregateRows } from "./maintenanceScope";
import {
  publishTeamBatch,
  previewDraftRatings,
  publishDraftRatings,
  readTeamDraftInputs,
  applyBatch,
  publishKeeperBatch,
  applyMarketBatch,
  completeSeasonTalentBatch,
  rollbackBatch,
  readScopeIds,
  readInventory,
} from "./gshlImpactRatings";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";

const secret = "test-rating-secret";
const next = {
  Rating: -25,
  averageRating: -5,
  ratingVersion: "gshl-category-impact-v3",
  ratingAppearances: 5,
};
const tables = [
  "playerDayStatLines",
  "playerWeekStatLines",
  "playerSplitStatLines",
  "playerTotalStatLines",
  "playerCareerSplitStatLines",
  "playerCareerTotalStatLines",
  "teamDayStatLines",
  "teamWeekStatLines",
  "teamSeasonStatLines",
];
void test("population reads enforce authorized indexed scopes and bounded inventories", async () =>
  authenticated(async () => {
    const f = fixture();
    f.put("playerDayStatLines", "other", { weekId: "other-week" });
    f.put("playerDayStatLines", "aaa", { weekId: "week" });
    const base = { serverSecret: secret, table: "playerDayStatLines" };
    assert.deepEqual(
      await invokeMutation(readScopeIds, f.ctx, {
        ...base,
        field: "weekId",
        id: "week",
      }),
      { ids: ["aaa", "line"], continueCursor: "2000", isDone: true },
    );
    for (const args of [
      base,
      { ...base, field: "seasonId", id: "season" },
      { ...base, serverSecret: "wrong", field: "weekId", id: "week" },
      { ...base, table: "players", field: "weekId", id: "week" },
    ])
      await assert.rejects(invokeMutation(readScopeIds, f.ctx, args));
    for (const table of tables.filter((t) => t !== "playerDayStatLines")) {
      f.put(table, "row-" + table, { seasonId: "season" });
      const career = table.startsWith("playerCareer");
      assert.deepEqual(
        await invokeMutation(readScopeIds, f.ctx, {
          serverSecret: secret,
          table,
          ...(career ? {} : { field: "seasonId", id: "season" }),
        }),
        {
          ids: ["row-" + table],
          continueCursor: "2000",
          isDone: true,
        },
      );
      await assert.rejects(
        invokeMutation(readScopeIds, f.ctx, {
          serverSecret: secret,
          table,
          ...(career ? { field: "seasonId", id: "season" } : {}),
        }),
      );
    }
    f.put("seasons", "s", { name: "season" });
    assert.equal(
      (
        (await invokeMutation(readInventory, f.ctx, {
          serverSecret: secret,
        })) as { seasons: unknown[] }
      ).seasons.length,
      1,
    );
    await assert.rejects(
      invokeMutation(readInventory, f.ctx, { serverSecret: "wrong" }),
    );
    for (let i = 0; i < 213; i++) f.put("teams", "t" + i, {});
    await assert.rejects(
      invokeMutation(readInventory, f.ctx, { serverSecret: secret }),
      /bound/,
    );
    for (let i = 0; i < 12001; i++)
      f.put("playerDayStatLines", "overflow" + i, { weekId: "overflow" });
    const firstOverflowPage = (await invokeMutation(readScopeIds, f.ctx, {
      ...base,
      field: "weekId",
      id: "overflow",
    })) as { ids: string[]; isDone: boolean };
    assert.equal(firstOverflowPage.ids.length, 2000);
    assert.equal(firstOverflowPage.isDone, false);
  }));

void test("career identity populations above Convex's array limit paginate into bounded complete pages", async () =>
  authenticated(async () => {
    const f = mutationFixture();
    for (let i = 0; i < 10892; i++)
      f.put(
        "playerCareerSplitStatLines",
        `career-${String(i).padStart(5, "0")}`,
        { playerId: `p${i}` },
      );
    let cursor: string | null = null,
      done = false,
      pages = 0;
    const seen = new Set<string>();
    while (!done) {
      const page: { ids: string[]; continueCursor: string; isDone: boolean } =
        await invokeMutation(readScopeIds, f.ctx, {
          serverSecret: secret,
          table: "playerCareerSplitStatLines",
          cursor,
        });
      assert.ok(page.ids.length <= 2000);
      for (const id of page.ids) {
        assert.ok(!seen.has(id));
        seen.add(id);
      }
      cursor = page.continueCursor;
      done = page.isDone;
      pages++;
    }
    assert.equal(pages, 6);
    assert.equal(seen.size, 10892);
    assert.deepEqual(
      [...seen].sort(),
      f
        .rows("playerCareerSplitStatLines")
        .map((r) => r._id)
        .sort(),
    );
  }));
async function authenticated(run: () => Promise<void>) {
  const previous = process.env.CONVEX_SERVER_SECRET;
  process.env.CONVEX_SERVER_SECRET = secret;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
}

void test("indexed player-day scope above8192 returns complete bounded pages without other-week identities", async () =>
  authenticated(async () => {
    const f = mutationFixture();
    for (let i = 0; i < 9000; i++)
      f.put("playerDayStatLines", `day-${String(i).padStart(5, "0")}`, {
        weekId: "long-week",
      });
    f.put("playerDayStatLines", "unrelated", { weekId: "other-week" });
    const ids: string[] = [];
    let cursor: string | null = null,
      done = false,
      pages = 0;
    while (!done) {
      const result: { ids: string[]; continueCursor: string; isDone: boolean } =
        await invokeMutation(readScopeIds, f.ctx, {
          serverSecret: secret,
          table: "playerDayStatLines",
          field: "weekId",
          id: "long-week",
          cursor,
        });
      assert.ok(result.ids.length <= 2000);
      ids.push(...result.ids);
      cursor = result.continueCursor;
      done = result.isDone;
      pages++;
    }
    assert.equal(pages, 5);
    assert.equal(ids.length, 9000);
    assert.equal(new Set(ids).size, 9000);
    assert.ok(!ids.includes("unrelated"));
  }));
function fixture(table = "playerDayStatLines", rating: unknown = "55.00") {
  const f = mutationFixture();
  Object.assign(f.ctx.db, {
    replace: async (id: string, value: Record<string, unknown>) => {
      f.put("playerDayPerformanceIndex", id, value);
    },
  });
  f.put(table, "line", {
    seasonId: "season",
    weekId: "week",
    gshlTeamId: "team",
    playerId: "player",
    date: "2020-01-01",
    posGroup: "F",
    GP: 1,
    G: 2,
    updatedAt: 123,
    ...(rating === undefined ? {} : { Rating: rating }),
  });
  return { ...f, expected: structuredClone(f.get("line")!) };
}
function restore(row: Record<string, unknown>) {
  return Object.fromEntries(
    ["Rating", "averageRating", "ratingVersion", "ratingAppearances"].map(
      (field) => [
        field,
        Object.hasOwn(row, field)
          ? { present: true, value: row[field] }
          : { present: false },
      ],
    ),
  );
}

void test("dry runs and idempotent apply preserve every nonrating field on category impact models", async () =>
  authenticated(async () => {
    for (const table of tables) {
      const f = fixture(table);
      const args = {
        serverSecret: secret,
        table,
        rows: [{ id: "line", expected: f.expected, next }],
      };
      if (table === "teamWeekStatLines" || table === "teamSeasonStatLines") {
        await assert.rejects(
          invokeMutation(applyBatch, f.ctx, args),
          /team performance/,
        );
        continue;
      }
      assert.deepEqual(await invokeMutation(applyBatch, f.ctx, args), {
        table,
        apply: false,
        total: 1,
        updated: 0,
        wouldUpdate: 1,
        already: 0,
      });
      assert.deepEqual(f.get("line"), f.expected);
      const applied = await invokeMutation(applyBatch, f.ctx, {
        ...args,
        apply: true,
      });
      assert.deepEqual(applied, {
        table,
        apply: true,
        total: 1,
        updated: 1,
        wouldUpdate: 0,
        already: 0,
      });
      assert.deepEqual(f.get("line"), { ...f.expected, ...next });
      assert.equal(f.rows(table).length, 1);
      assert.deepEqual(
        await invokeMutation(applyBatch, f.ctx, { ...args, apply: true }),
        {
          table,
          apply: true,
          total: 1,
          updated: 0,
          wouldUpdate: 0,
          already: 1,
        },
      );
      if (table === "playerDayStatLines") {
        assert.equal(f.rows("playerDayPerformanceIndex").length, 1);
        assert.equal(
          (
            f.rows("playerDayPerformanceIndex")[0]!.scores as Record<
              string,
              unknown
            >
          ).Rating,
          0.2,
        );
      }
    }
  }));

void test("complete batch CAS preflight rejects stat changes even when rating fields already match", async () =>
  authenticated(async () => {
    const f = fixture();
    f.put("playerDayStatLines", "other", { ...f.expected, G: 3 });
    const other = structuredClone(f.get("other")!);
    f.get("other")!.G = 4;
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        serverSecret: secret,
        table: "playerDayStatLines",
        apply: true,
        rows: [
          { id: "line", expected: f.expected, next },
          { id: "other", expected: other, next },
        ],
      }),
      /preimage changed/,
    );
    assert.deepEqual(f.get("line"), f.expected);
    await invokeMutation(applyBatch, f.ctx, {
      serverSecret: secret,
      table: "playerDayStatLines",
      apply: true,
      rows: [{ id: "line", expected: f.expected, next }],
    });
    f.get("line")!.updatedAt = 124;
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        serverSecret: secret,
        table: "playerDayStatLines",
        rows: [{ id: "line", expected: f.expected, next }],
      }),
      /preimage changed/,
    );
  }));

void test("authorization, table scope, batch size, canonical IDs and exact next fields fail closed", async () =>
  authenticated(async () => {
    const f = fixture(),
      base = {
        serverSecret: secret,
        table: "playerDayStatLines",
        rows: [{ id: "line", expected: f.expected, next }],
      };
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, { ...base, serverSecret: "wrong" }),
      /Unauthorized/,
    );
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        ...base,
        table: "playerNhlStatLines",
      }),
      /Unsupported/,
    );
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        ...base,
        rows: [base.rows[0], base.rows[0]],
      }),
      /unique/,
    );
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        ...base,
        rows: Array.from({ length: 101 }, (_, i) => ({
          ...base.rows[0],
          id: String(i),
        })),
      }),
      /100/,
    );
    for (const change of [
      { ratingVersion: "other" },
      { ratingAppearances: 1.5 },
      { Rating: Infinity },
      { averageRating: NaN },
      { salary: 999 },
    ])
      await assert.rejects(
        invokeMutation(applyBatch, f.ctx, {
          ...base,
          rows: [{ ...base.rows[0], next: { ...next, ...change } }],
        }),
        /Invalid/,
      );
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        ...base,
        rows: [
          { ...base.rows[0], expected: { _id: "line", _creationTime: 1 } },
        ],
      }),
      /preimage changed/,
    );
    await assert.rejects(
      invokeMutation(applyBatch, f.ctx, {
        ...base,
        rows: [
          { ...base.rows[0], expected: { ...f.expected, _id: "different" } },
        ],
      }),
      /canonical/,
    );
    assert.deepEqual(f.get("line"), f.expected);
  }));

void test("rollback restores strings, nulls and absent rating fields exactly and updates the day index", async () =>
  authenticated(async () => {
    for (const old of ["55.00", null, undefined]) {
      const f = fixture("playerDayStatLines", old),
        apply = {
          serverSecret: secret,
          table: "playerDayStatLines",
          rows: [{ id: "line", expected: f.expected, next }],
        };
      if (old === undefined) {
        delete f.get("line")!.Rating;
        delete f.expected.Rating;
      }
      await invokeMutation(applyBatch, f.ctx, { ...apply, apply: true });
      const args = {
        serverSecret: secret,
        table: "playerDayStatLines",
        rows: [
          {
            id: "line",
            expected: structuredClone(f.get("line")!),
            restore: restore(f.expected),
          },
        ],
      };
      await invokeMutation(rollbackBatch, f.ctx, args);
      assert.equal(f.get("line")!.Rating, -25);
      await invokeMutation(rollbackBatch, f.ctx, { ...args, apply: true });
      assert.deepEqual(f.get("line"), f.expected);
      assert.deepEqual(
        await invokeMutation(rollbackBatch, f.ctx, { ...args, apply: true }),
        {
          table: "playerDayStatLines",
          apply: true,
          total: 1,
          updated: 0,
          wouldUpdate: 0,
          already: 1,
        },
      );
      const scores = f.rows("playerDayPerformanceIndex")[0]!.scores as Record<
        string,
        unknown
      >;
      // The restored source has no rating version, so it displays no grade.
      assert.equal(Object.hasOwn(scores, "Rating"), false);
    }
  }));

void test("rollback refuses changed postimages and ambiguous field absence representations", async () =>
  authenticated(async () => {
    const f = fixture();
    await invokeMutation(applyBatch, f.ctx, {
      serverSecret: secret,
      table: "playerDayStatLines",
      apply: true,
      rows: [{ id: "line", expected: f.expected, next }],
    });
    const expected = structuredClone(f.get("line")!),
      originalRestore = restore(f.expected);
    const args = {
      serverSecret: secret,
      table: "playerDayStatLines",
      apply: true,
      rows: [{ id: "line", expected, restore: originalRestore }],
    };
    f.get("line")!.G = 9;
    await assert.rejects(
      invokeMutation(rollbackBatch, f.ctx, args),
      /postimage changed/,
    );
    f.get("line")!.G = expected.G;
    await assert.rejects(
      invokeMutation(rollbackBatch, f.ctx, {
        ...args,
        rows: [
          {
            id: "line",
            expected,
            restore: {
              ...originalRestore,
              averageRating: { present: false, value: null },
            },
          },
        ],
      }),
      /field presence/,
    );
    assert.deepEqual(f.get("line"), expected);
  }));

void test("scheduled aggregates replace the generic grade using the season calendar", async () =>
  authenticated(async () => {
    const table = "playerTotalStatLines";
    const f = fixture(table);
    f.put("seasons", "season", { year: "2022" });
    const row = {
      seasonId: "season",
      seasonType: "RS",
      playerId: "player",
      posGroup: "G",
      Rating: 25,
      ratingAppearances: 30,
      ratingVersion: "gshl-category-impact-v3-market-v1",
      performanceRating: 68.96,
    };
    f.put(table, "line", row);
    await invokeMutation(upsertAggregateRows, f.ctx, {
      serverSecret: secret,
      table,
      rows: [row],
    });
    assert.equal(f.get("line")?.performanceRating, 69.45);
    assert.equal(f.get("line")?.Rating, 25);
  }));

void test("market-only publication preserves calibrated player days", async () =>
  authenticated(async () => {
    const table = "playerDayStatLines";
    const f = fixture(table);
    const expected = {
      ...f.expected,
      GP: 1,
      performanceRatingVersion: "gshl-day-v1",
      performanceRating: 1.1,
    };
    f.put(table, "line", expected);
    await invokeMutation(applyMarketBatch, f.ctx, {
      serverSecret: secret,
      table,
      apply: true,
      rows: [
        {
          id: "line",
          expected,
          next: {
            Rating: -3,
            averageRating: -3,
            ratingAppearances: 1,
            ratingVersion: "gshl-category-impact-v3-market-v1",
          },
        },
      ],
    });
    assert.equal(f.get("line")?.performanceRating, 1.1);
    assert.equal(f.get("line")?.performanceRatingVersion, "gshl-day-v1");
    assert.equal(f.get("line")?.Rating, -3);
    assert.equal(f.get("line")?.performanceValue, undefined);
  }));

void test("market-only publication keeps a position grade until its contribution changes", async () =>
  authenticated(async () => {
    const table = "playerWeekStatLines";
    const ratingVersion = "gshl-category-impact-v3-market-v1";
    for (const [Rating, grade, version] of [
      [12, 76.1, "gshl-position-v1"],
      [13, 90, ratingVersion],
    ] as const) {
      const f = fixture(table);
      const expected = {
        ...f.expected,
        Rating: 12,
        ratingAppearances: 1,
        ratingVersion,
        performanceRating: 76.1,
        performanceRatingVersion: "gshl-position-v1",
      };
      f.put(table, "line", expected);
      await invokeMutation(applyMarketBatch, f.ctx, {
        serverSecret: secret,
        table,
        apply: true,
        rows: [
          {
            id: "line",
            expected,
            next: {
              Rating,
              averageRating: Rating,
              ratingAppearances: 1,
              ratingVersion,
            },
          },
        ],
      });
      assert.equal(f.get("line")?.performanceRating, grade);
      assert.equal(f.get("line")?.performanceRatingVersion, version);
    }
  }));

void test("market publication uses the stored season type for the display grade", async () =>
  authenticated(async () => {
    for (const seasonType of ["RS", "PO"]) {
      const table = "playerTotalStatLines";
      const f = fixture(table);
      f.put("seasons", "season", { year: "2022" });
      const expected = { ...f.expected, seasonType, posGroup: "G", GS: 30 };
      f.put(table, "line", expected);
      await invokeMutation(applyMarketBatch, f.ctx, {
        serverSecret: secret,
        table,
        apply: true,
        rows: [
          {
            id: "line",
            expected,
            next: {
              ...next,
              Rating: 25,
              ratingAppearances: 30,
              averageRating: 0.83333,
              ratingVersion: "gshl-category-impact-v3-market-v1",
            },
          },
        ],
      });
      assert.equal(
        f.get("line")?.performanceRating,
        seasonType === "RS" ? 69.45 : 57.42,
      );
      assert.equal(f.get("line")?.Rating, 25);
    }
  }));

void test("playoff publication grades only playoff player totals and splits", async () =>
  authenticated(async () => {
    const ratingVersion = "gshl-category-impact-v3-market-playoff-v1";
    const publish = async (table: string, seasonType: string) => {
      const f = fixture(table);
      f.put("seasons", "season", { year: "2022" });
      const expected = { ...f.expected, seasonType, posGroup: "F", GS: 10 };
      f.put(table, "line", expected);
      await invokeMutation(applyMarketBatch, f.ctx, {
        serverSecret: secret,
        table,
        apply: true,
        rows: [
          {
            id: "line",
            expected,
            next: {
              Rating: 29,
              averageRating: 2.9,
              ratingAppearances: 10,
              ratingVersion,
            },
          },
        ],
      });
      return f.get("line");
    };
    for (const table of ["playerTotalStatLines", "playerSplitStatLines"]) {
      for (const seasonType of ["PO", "LT"]) {
        const line = await publish(table, seasonType);
        assert.equal(line?.performanceRating, 90);
        assert.equal(line?.performanceRatingVersion, ratingVersion);
      }
      await assert.rejects(publish(table, "RS"), /playoff player/);
    }
    await assert.rejects(
      publish("playerWeekStatLines", "PO"),
      /playoff player/,
    );
  }));

void test("market updates enforce authorization, row identity, scope and replay", async () =>
  authenticated(async () => {
    for (const table of [...tables, "playerNhlStatLines"]) {
      const f = fixture(table);
      const fields =
        table === "playerNhlStatLines"
          ? { seasonRating: 80 }
          : { ...next, ratingVersion: "gshl-category-impact-v3-market-v1" };
      const args = {
        serverSecret: secret,
        table,
        rows: [{ id: "line", expected: f.expected, next: fields }],
      };
      await assert.rejects(
        invokeMutation(applyMarketBatch, f.ctx, {
          ...args,
          serverSecret: "wrong",
        }),
        /Unauthorized/,
      );
      if (table === "teamWeekStatLines" || table === "teamSeasonStatLines") {
        await assert.rejects(
          invokeMutation(applyMarketBatch, f.ctx, args),
          /team performance/,
        );
        continue;
      }
      await assert.rejects(
        invokeMutation(applyMarketBatch, f.ctx, {
          ...args,
          rows: [{ ...args.rows[0], expected: { ...f.expected, G: 99 } }],
        }),
        /preimage/,
      );
      assert.deepEqual(await invokeMutation(applyMarketBatch, f.ctx, args), {
        total: 1,
        already: 0,
        updated: 0,
        wouldUpdate: 1,
      });
      assert.deepEqual(f.get("line"), f.expected);
      await invokeMutation(applyMarketBatch, f.ctx, { ...args, apply: true });
      assert.equal(f.get("line")?.G, 2);
      assert.equal(f.get("line")?.updatedAt, 123);
      assert.deepEqual(await invokeMutation(applyMarketBatch, f.ctx, args), {
        total: 1,
        already: 1,
        updated: 0,
        wouldUpdate: 0,
      });
    }
  }));
void test("keeper publication pairs profile and current line and preserves contract fields", async () =>
  authenticated(async () => {
    const f = mutationFixture();
    f.put("seasons", "s", { isActive: true });
    f.put("players", "p", {
      isActive: true,
      salary: 1000000,
      overallRk: 90,
      overallRating: 63,
      nhlSalary: 5000000,
    });
    f.put("playerNhlStatLines", "n", {
      playerId: "p",
      seasonId: "s",
      GP: 26,
      seasonRating: 70,
      overallRating: 63,
      salary: 1000000,
    });
    const row = {
      player: f.get("p"),
      line: f.get("n"),
      next: { overallRating: 78, overallRk: 15, salary: 9500000 },
    };
    const args = {
      seasonId: "s",
      serverSecret: secret,
      rows: [row],
      apply: false,
    };
    const run = (changes: Record<string, unknown>) =>
      invokeMutation(publishKeeperBatch, f.ctx, { ...args, ...changes });
    await assert.rejects(run({ serverSecret: "bad" }), /Unauthorized/);
    await assert.rejects(run({ seasonId: "wrong" }), /season changed/);
    await assert.rejects(
      run({ rows: [{ ...row, next: { ...row.next, salary: 1 } }] }),
      /grade/,
    );
    await assert.rejects(
      run({ rows: [{ ...row, line: { ...row.line, GP: 10 } }] }),
      /source changed/,
    );
    assert.deepEqual(await run({}), { total: 1, wouldUpdate: 1, updated: 0 });
    assert.equal(f.get("p")?.salary, 1000000);
    assert.deepEqual(await run({ apply: true }), {
      total: 1,
      wouldUpdate: 0,
      updated: 1,
    });
    assert.equal(f.get("p")?.nhlSalary, 5000000);
    assert.equal(f.get("p")?.overallRk, 15);
    assert.equal(f.get("n")?.seasonRating, 70);
    assert.equal(f.get("n")?.salary, 9500000);
    assert.deepEqual(await run({ apply: true }), {
      total: 1,
      wouldUpdate: 0,
      updated: 0,
    });
    // Overall arrives beside the price and changes neither it nor its rank.
    const overall = (currentRating: number | null, currentRk: number | null) =>
      run({
        apply: true,
        rows: [
          {
            player: f.get("p"),
            line: f.get("n"),
            next: { ...row.next, currentRating, currentRk },
          },
        ],
      });
    await assert.rejects(overall(81, null), /Invalid keeper grade/);
    await assert.rejects(overall(101, 4), /Invalid keeper grade/);
    assert.equal(
      ((await overall(81, 4)) as { updated: number }).updated,
      1,
    );
    assert.equal(f.get("p")?.currentRating, 81);
    assert.equal(f.get("p")?.currentRk, 4);
    assert.equal(f.get("p")?.overallRk, 15);
    assert.equal(f.get("p")?.salary, 9500000);
    assert.equal(f.get("n")?.currentRating, undefined);
  }));

void test("team weeks publish the performance pair independently of entering power", async () =>
  authenticated(async () => {
    const table = "teamWeekStatLines";
    const f = fixture(table);
    const publish = (next: Record<string, unknown>) =>
      invokeMutation(publishTeamBatch, f.ctx, {
        serverSecret: secret,
        table,
        apply: true,
        rows: [{ id: "line", expected: f.expected, next }],
      });
    await assert.rejects(
      publish({ teamGrade: 88 }),
      /Invalid team rating patch/,
    );
    await assert.rejects(
      publish({ performanceRating: 88 }),
      /Incomplete weekly/,
    );
    const performance = { performanceRating: 88, performanceImpact: 0.7 };
    await publish(performance);
    assert.deepEqual(f.get("line"), { ...f.expected, ...performance });
  }));

void test("team publication protects official results, rejects drift and retries safely", async () =>
  authenticated(async () => {
    const f = fixture("matchups");
    const run = (next: Record<string, unknown>, apply = false) =>
      invokeMutation(publishTeamBatch, f.ctx, {
        serverSecret: secret,
        table: "matchups",
        apply,
        rows: [{ id: "line", expected: f.expected, next }],
      });
    await assert.rejects(
      run({ homeScore: 7 }, true),
      /Invalid team rating patch/,
    );
    await assert.rejects(run({ rating: 72 }), /Invalid team rating patch/);
    assert.deepEqual(await run({ previewRating: 72 }), {
      changed: 1,
      already: 0,
    });
    assert.deepEqual(f.get("line"), f.expected);
    await run({ previewRating: 72 }, true);
    assert.deepEqual(await run({ previewRating: 72 }, true), {
      changed: 0,
      already: 1,
    });
    await assert.rejects(run({ previewRating: 74 }, true), /source changed/);
  }));

void test("position grades change only display fields on verified market periods", async () =>
  authenticated(async () => {
    const next = {
      performanceRating: 83.2,
      performanceRatingVersion: "gshl-position-v1",
    };
    const publish = async (table: string, source = {}, patch = {}) => {
      const f = fixture(table);
      const expected = {
        ...f.expected,
        ratingVersion: marketVersion(table),
        Rating: 12,
        ratingAppearances: 6,
        GS: 6,
        ...source,
      };
      f.put(table, "line", expected);
      const run = () =>
        invokeMutation(applyMarketBatch, f.ctx, {
          serverSecret: secret,
          table,
          apply: true,
          rows: [{ id: "line", expected, next: { ...next, ...patch } }],
        });
      await run();
      assert.deepEqual(f.get("line"), { ...expected, ...next, ...patch });
      await run();
    };
    for (const table of [
      "playerWeekStatLines",
      "playerSplitStatLines",
      "playerTotalStatLines",
      "playerCareerSplitStatLines",
      "playerCareerTotalStatLines",
    ])
      await publish(table);
    await publish(
      "playerTotalStatLines",
      { Rating: 0, ratingAppearances: 0, GS: 0 },
      { performanceRating: null },
    );
    for (const [table, source, patch] of [
      ["playerDayStatLines", {}, {}],
      ["teamWeekStatLines", {}, {}],
      ["playerTotalStatLines", { GS: 7 }, {}],
      ["playerTotalStatLines", {}, { performanceRating: 101 }],
      ["playerTotalStatLines", {}, { performanceRating: null }],
      [
        "playerTotalStatLines",
        { ratingVersion: "gshl-category-impact-v3-market-playoff-v1" },
        {},
      ],
      // These curves were refit, so an earlier contribution cannot use them.
      [
        "playerWeekStatLines",
        { ratingVersion: "gshl-category-impact-v3-market-v1" },
        {},
      ],
    ] as const)
      await assert.rejects(publish(table, source, patch), /positional rating/);
  }));

void test("season backfill compares and writes contribution and grade atomically", async () =>
  authenticated(async () => {
    const table = "playerTotalStatLines";
    const f = fixture(table);
    const expected = { ...f.expected, GS: 2 };
    f.put(table, "line", expected);
    const next = {
      Rating: 8,
      averageRating: 4,
      ratingAppearances: 2,
      ratingVersion: marketVersion(table),
      performanceRating: 72,
      performanceRatingVersion: "gshl-position-v1",
    };
    const run = (apply: boolean, patch = {}) =>
      invokeMutation(applyMarketBatch, f.ctx, {
        serverSecret: secret,
        table,
        apply,
        rows: [{ id: "line", expected, next: { ...next, ...patch } }],
      });
    await assert.rejects(run(true, { performanceRating: 101 }), /combined/);
    await assert.rejects(run(true, { ratingAppearances: 3 }), /combined/);
    await run(false);
    assert.deepEqual(f.get("line"), expected);
    await run(true);
    await run(true);
    assert.deepEqual(f.get("line"), {
      ...expected,
      ...next,
    });
  }));

void test("live season talent publishes once and rejects drift and invalid ranks", async () =>
  authenticated(async () => {
    const table = "playerNhlStatLines";
    const f = fixture(table);
    f.put("seasons", "season", { year: "2027" });
    const expected = {
      ...f.expected,
      GP: 20,
      nhlStatsSourceSha256: "hash",
      hockeyRating: {},
    };
    f.put(table, "line", expected);
    const talent = {
      seasonTalent: 88.12,
      seasonTalentRank: 3,
      seasonTalentLeagueRank: 9,
      seasonTalentStatus: "live",
    };
    const run = (apply: boolean, patch = {}, serverSecret = secret) =>
      invokeMutation(completeSeasonTalentBatch, f.ctx, {
        serverSecret,
        apply,
        rows: [{ id: "line", expected, ...talent, ...patch }],
      });
    await assert.rejects(run(true, {}, "wrong"), /Unauthorized/);
    await assert.rejects(run(true, { seasonTalentRank: 10 }), /season talent/);
    assert.deepEqual(await run(false), {
      total: 1,
      already: 0,
      updated: 0,
      wouldUpdate: 1,
    });
    assert.deepEqual(f.get("line"), expected);
    await run(true);
    assert.deepEqual(f.get("line"), { ...expected, ...talent });
    assert.equal(((await run(true)) as { already: number }).already, 1);
    f.put(table, "line", { ...expected, GP: 21 });
    await assert.rejects(run(true), /preimage changed/);
  }));

void test("team season rebuild requires all members and checks every preimage before writing", async () =>
  authenticated(async () => {
    const f = mutationFixture();
    const rows = ["a", "b"].map((team) => {
      f.put("teams", team, { seasonId: "season" });
      const id = "stats-" + team;
      f.put("teamSeasonStatLines", id, {
        seasonId: "season",
        seasonType: "RS",
        gshlTeamId: team,
      });
      return {
        id,
        expected: { ...f.get(id)! },
        next: { ...next, calderRating: 50, calderRk: 1 },
      };
    });
    const run = (entries: typeof rows) =>
      invokeMutation(publishTeamBatch, f.ctx, {
        serverSecret: secret,
        table: "teamSeasonStatLines",
        rebuildSeasonId: "season",
        apply: true,
        rows: entries,
      });
    await assert.rejects(run(rows.slice(0, 1)), /Incomplete team rebuild/);
    await assert.rejects(
      run([
        rows[0]!,
        { ...rows[1]!, expected: { ...rows[1]!.expected, _creationTime: 200 } },
      ]),
      /source changed/,
    );
    assert.equal(f.get(rows[0]!.id)?.calderRating, undefined);
    assert.deepEqual(await run(rows), { changed: 2, already: 0 });
    assert.deepEqual(await run(rows), { changed: 0, already: 2 });
  }));

void test("draft rating reads and writes require operator credentials", async () =>
  authenticated(async () => {
    const f = mutationFixture();
    const args = { serverSecret: "wrong", seasonId: "season" };
    await assert.rejects(
      invokeMutation(previewDraftRatings, f.ctx, args),
      /Unauthorized/,
    );
    await assert.rejects(
      invokeMutation(readTeamDraftInputs, f.ctx, args),
      /Unauthorized/,
    );
    await assert.rejects(
      invokeMutation(publishDraftRatings, f.ctx, {
        ...args,
        revision: "invalid",
      }),
      /Unauthorized/,
    );
  }));

void test("NHL batches preserve the published grades and advance the revision once per season", async () =>
  authenticated(async () => {
    const table = "playerNhlStatLines";
    const f = fixture(table);
    f.put(table, "other", { seasonId: "season", playerId: "other" });
    f.put("nhlSeasonRatings", "published", { seasonId: "season", rows: [] });
    const result = await invokeMutation(applyMarketBatch, f.ctx, {
      serverSecret: secret,
      table,
      publishAfterBatches: true,
      apply: true,
      rows: ["line", "other"].map((id) => ({
        id,
        expected: structuredClone(f.get(id)),
        next: { seasonRating: 83 },
      })),
    });
    assert.equal(result.statsRevision, 1);
    assert.ok(f.get("published"));
    assert.equal(f.get("other")?.seasonRating, 83);
  }));

void test("only an opening-day rollover can refresh a published preview before handoff", async (t) =>
  authenticated(async () => {
    t.mock.method(Date, "now", () => Date.parse("2030-01-07T08:00:00Z"));
    const f = fixture("matchups");
    const prior = { seasonId: "season", weekNum: 1 };
    f.put("weeks", "previous", prior);
    f.put("weeks", "week", {
      seasonId: "season",
      weekNum: 2,
      startDate: Date.parse("2030-01-07T00:00:00Z"),
    });
    const expected = { ...f.expected, previewRating: 40, isComplete: false };
    f.put("matchups", "line", expected);
    const args = { serverSecret: secret, table: "matchups" };
    await assert.rejects(
      invokeMutation(upsertByCompositeKey, f.ctx, {
        ...args,
        keyColumns: ["id"],
        rows: [{ id: "line", previewRating: 55 }],
      }),
      /canonical matchup/,
    );
    await assert.rejects(
      invokeMutation(updateById, f.ctx, {
        ...args,
        id: "line",
        data: { previewRating: 55 },
      }),
      /frozen/,
    );
    const publish = (next: Record<string, unknown>) =>
      invokeMutation(publishTeamBatch, f.ctx, {
        ...args,
        apply: true,
        afterWeekId: "previous",
        rows: [{ id: "line", expected, next }],
      });
    await assert.rejects(
      publish({ performanceRating: 50 }),
      /Incomplete matchup/,
    );
    await assert.rejects(publish({ homeRank: 0 }), /Invalid matchup rank/);
    await assert.rejects(
      publish({ previewRating: -1 }),
      /Invalid matchup grade/,
    );
    assert.deepEqual(await publish({ previewRating: 55 }), {
      changed: 1,
      already: 0,
    });
    assert.deepEqual(await publish({ previewRating: 55 }), {
      changed: 0,
      already: 1,
    });
    f.put("weeks", "previous", {
      ...prior,
      weeklyRefreshCompletedAt: Date.now(),
    });
    expected.previewRating = 55;
    await assert.rejects(publish({ previewRating: 65 }), /frozen/);
  }));
