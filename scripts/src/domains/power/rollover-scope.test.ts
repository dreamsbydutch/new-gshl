import assert from "node:assert/strict";
import test from "node:test";
import { matchupRatings } from "../../../../src/lib/utils/domain/matchup-rating";
import { scopePowerRolloverUpdates } from "./rollover-scope";

test("the final blend uses the published preview even if underlying projections changed", () => {
  for (const previewRating of [40, "40", 0]) {
    const { matchupUpdates } = scopePowerRolloverUpdates(
      "w",
      [{ id: "w", weekNum: 1 }],
      [{ id: "m", weekId: "w", previewRating }],
      {
        weekUpdates: [],
        matchupUpdates: [
          {
            id: "m",
            previewRating: 60,
            performanceRating: 80,
          },
        ],
      },
    );
    assert.equal(
      matchupRatings(matchupUpdates[0]!).rating,
      previewRating === 0 ? 60 : 70,
    );
    assert.deepEqual(matchupUpdates, [
      {
        id: "m",
        previewRating: Number(previewRating),
        performanceRating: 80,
      },
    ]);
  }
});

test("catch-up skips already finalized weeks and their matchup ranks", () => {
  const weeks = [
    { id: "w1", weekNum: 1 },
    { id: "w2", weekNum: 2, weeklyRefreshCompletedAt: 123 },
    { id: "w3", weekNum: 3 },
  ];
  const games = weeks.map((w) => ({ id: "m" + w.weekNum, weekId: w.id }));
  const scoped = scopePowerRolloverUpdates("w1", weeks, games, {
    weekUpdates: weeks.map((w) => ({ weekId: w.id, powerRk: 1 })),
    matchupUpdates: games.map((m) => ({ id: m.id, homeRank: 1 })),
  });
  assert.deepEqual(scoped.weekUpdates, [{ weekId: "w3", powerRk: 1 }]);
  assert.deepEqual(scoped.matchupUpdates, [{ id: "m3", homeRank: 1 }]);
});

test("Week 4 rollover publishes Week 5 power without rewriting Weeks 1–4 entering ranks", () => {
  const weeks = [
    { id: "w2", weekNum: 2 },
    { id: "w4", weekNum: 4 },
    { id: "w5", weekNum: 5 },
  ];
  const matchups = [
    { id: "m2", weekId: "w2" },
    { id: "m4", weekId: "w4" },
    { id: "m5", weekId: "w5" },
  ];
  const updates = {
    weekUpdates: weeks.map((week) => ({ weekId: week.id, powerRk: 7 })),
    matchupUpdates: matchups.map((matchup) => ({
      id: matchup.id,
      homeRank: 7,
    })),
  };
  const scoped = scopePowerRolloverUpdates("w4", weeks, matchups, updates);
  assert.deepEqual(scoped.weekUpdates, [{ weekId: "w5", powerRk: 7 }]);
  assert.deepEqual(scoped.matchupUpdates, [{ id: "m5", homeRank: 7 }]);
  assert.equal(updates.weekUpdates.length, 3);
  assert.deepEqual(scopePowerRolloverUpdates("w5", weeks, matchups, updates), {
    weekUpdates: [],
    matchupUpdates: [],
  });
  assert.throws(
    () => scopePowerRolloverUpdates("missing", weeks, matchups, updates),
    /boundary/,
  );
  assert.throws(
    () =>
      scopePowerRolloverUpdates("w4", weeks, matchups, {
        ...updates,
        matchupUpdates: [{ id: "missing" }],
      }),
    /unknown/,
  );
});

test("the next rollover leaves the currently published Week 5 rankings intact", () => {
  const updates = {
    weekUpdates: [
      { weekId: "w5", powerRk: 3, powerRating: 60 },
      { weekId: "w6", powerRk: 2, powerRating: 65 },
    ],
    matchupUpdates: [
      { id: "m5", homeRank: 3 },
      { id: "m6", homeRank: 2 },
    ],
  };
  const scoped = scopePowerRolloverUpdates(
    "w5",
    [
      { id: "w5", weekNum: 5 },
      { id: "w6", weekNum: 6 },
    ],
    [
      { id: "m5", weekId: "w5" },
      { id: "m6", weekId: "w6" },
    ],
    updates,
  );
  assert.deepEqual(scoped.weekUpdates, [updates.weekUpdates[1]]);
  assert.deepEqual(scoped.matchupUpdates, [updates.matchupUpdates[1]]);
});

test("two-week catch-up publishes both missing entering snapshots after the oldest ended week", () => {
  const weeks = [5, 6, 7, 8].map((weekNum) => ({ id: `w${weekNum}`, weekNum }));
  const updates = {
    weekUpdates: weeks.map((w) => ({ weekId: w.id, powerRk: 1 })),
    matchupUpdates: [],
  };
  assert.deepEqual(
    scopePowerRolloverUpdates("w6", weeks, [], updates).weekUpdates.map(
      (row) => row.weekId,
    ),
    ["w7", "w8"],
  );
  assert.equal(updates.weekUpdates.length, 4);
});

test("reopening an ended fixture clears its stale realized grade", () => {
  const game = {
    id: "m",
    weekId: "w",
    previewRating: 40,
    performanceRating: 80,
    isComplete: false,
  };
  const result = scopePowerRolloverUpdates(
    "w",
    [{ id: "w", weekNum: 1 }],
    [game],
    { weekUpdates: [], matchupUpdates: [{ id: "m", performanceRating: null }] },
  );
  assert.deepEqual(result.matchupUpdates, [
    { id: "m", previewRating: 40, performanceRating: null },
  ]);
});
