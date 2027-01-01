import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import {
  listSeasonRows,
  lineupDays,
  patchLineupDays,
  deleteAggregateRows,
  historicalSeasonRows,
  listWeekRows,
  patchRowsById,
  patchPlayerDays,
  upsertAggregateRows,
} from "./maintenanceScope";
import {
  MARKET_RATING_VERSION,
  MARKET_APPEARANCE_VERSION,
  PLAYOFF_RATING_VERSION,
  PLAYER_DAY_GRADE_VERSION,
} from "../src/lib/utils/domain/gshl-performance-rating";

void test("historical reads send only a digest on a hit and detect in-place corrections", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const f = mutationFixture();
    f.put("seasons", "season", { isActive: false });
    f.put("playerTotalStatLines", "line", { seasonId: "season", GP: 8 });
    const args = {
      serverSecret,
      seasonId: "season",
      table: "playerTotalStatLines",
    };
    const before = await invokeMutation(historicalSeasonRows, f.ctx, args);
    assert.ok(before.digest && before.payload);
    const warm = { ...args, knownDigest: before.digest };
    assert.deepEqual(await invokeMutation(historicalSeasonRows, f.ctx, warm), {
      digest: before.digest,
    });
    f.put("playerTotalStatLines", "line", { seasonId: "season", GP: 9 });
    const corrected = await invokeMutation(historicalSeasonRows, f.ctx, warm);
    assert.notEqual(corrected.digest, before.digest);
    assert.ok(corrected.payload?.includes('"GP":9'));
    f.put("seasons", "season", { isActive: true });
    assert.ok(
      (
        await invokeMutation(historicalSeasonRows, f.ctx, {
          ...args,
          knownDigest: corrected.digest,
        })
      ).payload,
    );
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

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

void test("upsertAggregateRows syncs performance rating fields across all player aggregate tables", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const secret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = secret;
  try {
    const fixture = mutationFixture();
    fixture.put("seasons", "season-2022", { year: "2022" });

    // 1. playerWeekStatLines: replaces stale performanceRating and syncs value/version
    fixture.put("playerWeekStatLines", "week-1", {
      seasonId: "season-2022",
      gshlTeamId: "team-1",
      playerId: "player-1",
      weekId: "week-1",
      posGroup: "F",
      Rating: 4,
      ratingAppearances: 2,
      ratingVersion: MARKET_RATING_VERSION,
      performanceRating: 60,
      performanceRatingVersion: "stale-version",
    });
    await invokeMutation(upsertAggregateRows, fixture.ctx, {
      serverSecret: secret,
      table: "playerWeekStatLines",
      rows: [
        {
          seasonId: "season-2022",
          gshlTeamId: "team-1",
          playerId: "player-1",
          weekId: "week-1",
          posGroup: "F",
          Rating: 13,
          ratingAppearances: 3,
          ratingVersion: MARKET_RATING_VERSION,
        },
        {
          seasonId: "season-2022",
          gshlTeamId: "team-1",
          playerId: "player-2",
          weekId: "week-1",
          posGroup: "F",
          Rating: 0,
          ratingAppearances: 0,
          ratingVersion: MARKET_RATING_VERSION,
        },
      ],
    });
    assert.equal(fixture.get("week-1")?.performanceRating, 90);
    assert.equal(fixture.get("week-1")?.Rating, 13);
    assert.equal(fixture.get("week-1")?.performanceValue, undefined);
    assert.equal(
      fixture.get("week-1")?.performanceRatingVersion,
      MARKET_RATING_VERSION,
    );
    const zeroWeek = fixture
      .rows("playerWeekStatLines")
      .find((row) => row.playerId === "player-2");
    assert.equal(zeroWeek?.performanceRating, null);
    assert.equal(zeroWeek?.Rating, 0);
    assert.equal(zeroWeek?.performanceValue, undefined);
    assert.equal(zeroWeek?.performanceRatingVersion, MARKET_RATING_VERSION);

    // 2. Playoff playerTotalStatLines and playerSplitStatLines
    for (const table of ["playerTotalStatLines", "playerSplitStatLines"]) {
      await invokeMutation(upsertAggregateRows, fixture.ctx, {
        serverSecret: secret,
        table,
        rows: [
          {
            seasonId: "season-2022",
            seasonType: "PO",
            ...(table === "playerSplitStatLines"
              ? { gshlTeamId: "team-1" }
              : {}),
            playerId: "player-po",
            posGroup: "F",
            Rating: 29,
            ratingAppearances: 10,
            ratingVersion: PLAYOFF_RATING_VERSION,
          },
        ],
      });
      const row = fixture.rows(table).find((r) => r.playerId === "player-po");
      assert.equal(row?.performanceRating, 90);
      assert.equal(row?.Rating, 29);
      assert.equal(row?.performanceValue, undefined);
      assert.equal(row?.performanceRatingVersion, PLAYOFF_RATING_VERSION);
    }

    // 3. Regular-season playerTotalStatLines uses season calendar and syncs value/version
    await invokeMutation(upsertAggregateRows, fixture.ctx, {
      serverSecret: secret,
      table: "playerTotalStatLines",
      rows: [
        {
          seasonId: "season-2022",
          seasonType: "RS",
          playerId: "player-rs",
          posGroup: "G",
          Rating: 25,
          ratingAppearances: 30,
          ratingVersion: MARKET_RATING_VERSION,
        },
      ],
    });
    const rsRow = fixture
      .rows("playerTotalStatLines")
      .find((r) => r.playerId === "player-rs");
    assert.equal(rsRow?.performanceRating, 69.45);
    assert.equal(rsRow?.Rating, 25);
    assert.equal(rsRow?.performanceValue, undefined);
    assert.equal(rsRow?.performanceRatingVersion, MARKET_RATING_VERSION);

    // 4. Career player tables
    for (const [table, anchor] of [
      ["playerCareerSplitStatLines", 500],
      ["playerCareerTotalStatLines", 1000],
    ] as const) {
      await invokeMutation(upsertAggregateRows, fixture.ctx, {
        serverSecret: secret,
        table,
        rows: [
          {
            ...(table === "playerCareerSplitStatLines"
              ? { gshlTeamId: "team-1" }
              : {}),
            playerId: "player-career",
            seasonType: "RS",
            Rating: anchor,
            ratingAppearances: 100,
            ratingVersion: MARKET_RATING_VERSION,
          },
        ],
      });
      const row = fixture
        .rows(table)
        .find((r) => r.playerId === "player-career");
      assert.equal(row?.performanceRating, 90);
      assert.equal(row?.Rating, anchor);
      assert.equal(row?.performanceValue, undefined);
      assert.equal(row?.performanceRatingVersion, MARKET_RATING_VERSION);
    }

    // 5. playerDayStatLines preserves calibrated day grades and updates non-calibrated days
    fixture.put("playerDayStatLines", "day-calibrated", {
      seasonId: "season-2022",
      gshlTeamId: "team-1",
      playerId: "player-1",
      weekId: "week-1",
      date: "2022-01-10",
      posGroup: "F",
      GP: 1,
      performanceRating: 82.5,
      performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
    });
    await invokeMutation(upsertAggregateRows, fixture.ctx, {
      serverSecret: secret,
      table: "playerDayStatLines",
      rows: [
        {
          seasonId: "season-2022",
          gshlTeamId: "team-1",
          playerId: "player-1",
          weekId: "week-1",
          date: "2022-01-10",
          posGroup: "F",
          GP: 1,
          Rating: 4,
          ratingAppearances: 1,
          ratingVersion: MARKET_RATING_VERSION,
        },
        {
          seasonId: "season-2022",
          gshlTeamId: "team-1",
          playerId: "player-2",
          weekId: "week-1",
          date: "2022-01-10",
          posGroup: "F",
          GP: 1,
          Rating: 8,
          ratingAppearances: 1,
          ratingVersion: MARKET_RATING_VERSION,
        },
      ],
    });
    assert.equal(fixture.get("day-calibrated")?.performanceRating, 82.5);
    assert.equal(
      fixture.get("day-calibrated")?.performanceRatingVersion,
      PLAYER_DAY_GRADE_VERSION,
    );
    assert.equal(fixture.get("day-calibrated")?.Rating, 4);
    assert.equal(fixture.get("day-calibrated")?.performanceValue, undefined);
    const uncalibratedDay = fixture
      .rows("playerDayStatLines")
      .find((r) => r.playerId === "player-2");
    assert.equal(uncalibratedDay?.performanceRating, 90);
    assert.equal(uncalibratedDay?.Rating, 8);
    assert.equal(uncalibratedDay?.performanceValue, undefined);
    assert.equal(
      uncalibratedDay?.performanceRatingVersion,
      MARKET_RATING_VERSION,
    );

    // 6. Team tables and non-market versions are untouched
    await invokeMutation(upsertAggregateRows, fixture.ctx, {
      serverSecret: secret,
      table: "teamWeekStatLines",
      rows: [
        {
          seasonId: "season-2022",
          weekId: "week-1",
          gshlTeamId: "team-1",
          Rating: 48,
          ratingAppearances: 10,
          ratingVersion: MARKET_RATING_VERSION,
        },
      ],
    });
    const teamWeek = fixture.rows("teamWeekStatLines")[0];
    assert.equal(teamWeek?.performanceRating, undefined);
    assert.equal(teamWeek?.performanceValue, undefined);
    assert.equal(teamWeek?.performanceRatingVersion, undefined);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("upsertAggregateRows keeps a position grade only with its own contribution", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const secret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = secret;
  try {
    const fixture = mutationFixture();
    const row = {
      seasonId: "season-2022",
      gshlTeamId: "team-1",
      playerId: "player-1",
      weekId: "week-1",
      posGroup: "F",
      Rating: 4,
      ratingAppearances: 2,
      ratingVersion: MARKET_RATING_VERSION,
    };
    const position = {
      performanceRating: 60,
      performanceRatingVersion: "gshl-position-v1",
    };
    fixture.put("playerWeekStatLines", "week-1", { ...row, ...position });
    const upsert = async (values: Record<string, unknown>) => {
      await invokeMutation(upsertAggregateRows, fixture.ctx, {
        serverSecret: secret,
        table: "playerWeekStatLines",
        rows: [{ ...row, ...values }],
      });
      const saved = fixture.get("week-1");
      return [saved?.performanceRating, saved?.performanceRatingVersion];
    };
    // Unchanged contribution keeps the stored grade.
    assert.deepEqual(await upsert({}), [60, "gshl-position-v1"]);
    // A supplied grade is published with its own version.
    assert.deepEqual(
      await upsert({ ...position, Rating: 5, performanceRating: 64 }),
      [64, "gshl-position-v1"],
    );
    // A new contribution without a grade falls back to the shared scale.
    assert.deepEqual(await upsert({ Rating: 13 }), [90, MARKET_RATING_VERSION]);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("maintenance writes keep the player-day index in step", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const f = mutationFixture();
    const table = "playerDayStatLines";
    const row = {
      seasonId: "season",
      gshlTeamId: "team",
      playerId: "player",
      weekId: "week",
      date: "2027-01-10",
      posGroup: "F",
      GP: 1,
      G: 1,
      Rating: 8,
      ratingAppearances: 1,
      ratingVersion: MARKET_RATING_VERSION,
      performanceRating: 76.1 as number | null,
      performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
    };
    const upsert = async (values: Partial<typeof row>) => {
      await invokeMutation(upsertAggregateRows, f.ctx, {
        serverSecret,
        table,
        rows: [{ ...row, ...values }],
      });
      const index = f.rows("playerDayPerformanceIndex");
      assert.equal(index.length, 1);
      return (index[0]!.scores as Record<string, number>).Rating;
    };
    assert.equal(await upsert({}), 76.1);
    assert.equal(await upsert({ performanceRating: 88.1 }), 88.1);
    assert.equal(await upsert({ performanceRating: null }), undefined);
    await invokeMutation(deleteAggregateRows, f.ctx, {
      serverSecret,
      table,
      ids: [f.rows(table)[0]!._id],
    });
    assert.equal(f.rows(table).length, 0);
    assert.equal(f.rows("playerDayPerformanceIndex").length, 0);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("day batches preserve calibrated grades and enforce season and finalized week scope", async () => {
  const f = mutationFixture();
  process.env.CONVEX_SERVER_SECRET = "test-only";
  f.put("weeks", "w", { seasonId: "s" });
  f.put("playerDayStatLines", "d", {
    seasonId: "s",
    weekId: "w",
    legacyId: "keep",
    posGroup: "F",
    GP: 0,
  });
  const data = {
    GP: 1,
    Rating: 1,
    ratingVersion: MARKET_APPEARANCE_VERSION,
    ratingAppearances: 1,
    performanceRating: 71,
    performanceRatingVersion: PLAYER_DAY_GRADE_VERSION,
  };
  const input = {
    seasonId: "s",
    serverSecret: "test-only",
    rows: [{ id: "d", data }],
  };
  const run = (patch = {}) =>
    invokeMutation(patchPlayerDays, f.ctx, { ...input, ...patch });
  await assert.rejects(run({ serverSecret: "wrong" }), /Unauthorized/);
  await assert.rejects(run({ seasonId: "other" }), /scope/);
  await assert.rejects(run({ rows: [...input.rows, ...input.rows] }), /unique/);
  assert.deepEqual(await run(), { updated: 1 });
  assert.equal(f.get("d")?.performanceRating, 71);
  assert.equal(f.get("d")?.legacyId, "keep");
  assert.equal(f.rows("playerDayPerformanceIndex").length, 1);
  f.put("weeks", "w", { seasonId: "s", weeklyRefreshCompletedAt: 1 });
  await assert.rejects(run(), /finalized/);
});

void test("team power writes separate replay observations and update compact history transactionally", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = crypto.randomUUID();
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  try {
    const f = mutationFixture(),
      table = "teamWeekStatLines",
      seasonId = "season";
    const identity = { seasonId, gshlTeamId: "team", weekId: "week" };
    const overallGrades = { player: [{ date: "2026-10-01", grade: 75 }] };
    const summary = {
      rosterSize: 12,
      unprovenPlayers: 1,
      unavailablePlayers: 0,
      snapshotDate: "2026-10-01",
      reference: "prior",
    };
    const write = async (powerRk: number) =>
      invokeMutation(upsertAggregateRows, f.ctx, {
        serverSecret,
        table,
        rows: [
          {
            ...identity,
            powerRk,
            powerRating: 60,
            powerTalentDetails: { ...summary, overallGrades },
          },
        ],
      });
    await write(1);
    await write(2);
    assert.equal(f.rows("powerObservations").length, 1);
    assert.equal(f.rows("powerSnapshots").length, 1);
    assert.deepEqual(f.rows("powerSnapshots")[0]?.rankings, [
      {
        weekId: "week",
        gshlTeamId: "team",
        powerRk: 2,
        powerRating: 60,
        formRating: null,
        talentRating: null,
        powerTalentModel: null,
        powerTalentDetails: summary,
      },
    ]);
    assert.doesNotMatch(JSON.stringify(f.rows(table)), /overallGrades/);
    const replay = await invokeMutation(listSeasonRows, f.ctx, {
      serverSecret,
      table,
      seasonId,
      cursor: null,
      includePowerObservations: true,
    });
    const id = f.rows(table)[0]!._id;
    assert.deepEqual(replay.items[0], {
      ...f.rows(table)[0],
      id,
      powerTalentDetails: { ...summary, overallGrades },
    });
    await invokeMutation(patchRowsById, f.ctx, {
      serverSecret,
      table,
      rows: [{ id, data: { powerRk: 3 } }],
    });
    assert.match(JSON.stringify(f.rows("powerSnapshots")), /"powerRk":3/);
    await invokeMutation(deleteAggregateRows, f.ctx, {
      serverSecret,
      table,
      ids: [id],
    });
    assert.deepEqual(f.rows("powerSnapshots")[0]?.rankings, []);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("lineup queries project the requested scope and reject stale or pending changes", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = (process.env.CONVEX_SERVER_SECRET = crypto.randomUUID());
  try {
    const f = mutationFixture();
    const table = "playerDayStatLines";
    const row = {
      seasonId: "s",
      weekId: "w",
      date: "2026-10-25",
      gshlTeamId: "t",
      playerId: "p",
      GP: 1,
      GS: 1,
      dailyPos: "C",
      Rating: 8,
      SOG: 11,
      updatedAt: 1,
    };
    f.put(table, "day", row);
    f.put(table, "other", { ...row, gshlTeamId: "other" });
    f.put(table, "week", { ...row, weekId: "other", date: "2026-10-26" });
    const read = () =>
      invokeMutation(lineupDays, f.ctx, {
        serverSecret,
        seasonId: "s",
        weekId: "w",
        teamId: "t",
        cursor: null,
      });
    const page = await read();
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0]!.id, "day");
    assert.ok(!("SOG" in page.items[0]!));
    const patch = { bestPos: "C", fullPos: "C", MS: "", BS: "", ADD: "" };
    const apply = (expected: unknown) =>
      invokeMutation(patchLineupDays, f.ctx, {
        serverSecret,
        rows: [{ id: "day", expected, patch }],
      });
    assert.equal(await apply(page.items[0]), 1);
    assert.equal(f.get("day")?.GS, 1);
    assert.equal(f.get("day")?.SOG, 11);
    await assert.rejects(apply(page.items[0]), /changed/);
    f.put(table, "day", { ...row, lineupAccountingFinalized: false });
    await assert.rejects(apply((await read()).items[0]), /pending/);
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});

void test("matchup correction reads only the requested week and retains canonical identity", async () => {
  const previous = process.env.CONVEX_SERVER_SECRET;
  const serverSecret = (process.env.CONVEX_SERVER_SECRET = crypto.randomUUID());
  try {
    const f = mutationFixture();
    f.put("matchups", "m", { seasonId: "s", weekId: "w" });
    f.put("matchups", "other", { seasonId: "s", weekId: "w2" });
    const result = await invokeMutation(listWeekRows, f.ctx, {
      serverSecret,
      table: "matchups",
      seasonId: "s",
      weekId: "w",
      cursor: null,
    });
    assert.deepEqual(
      result.items.map((row) => row.id),
      ["m"],
    );
  } finally {
    if (previous === undefined) delete process.env.CONVEX_SERVER_SECRET;
    else process.env.CONVEX_SERVER_SECRET = previous;
  }
});
