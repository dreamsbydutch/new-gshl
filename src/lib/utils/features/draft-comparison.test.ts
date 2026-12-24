import assert from "node:assert/strict";
import test from "node:test";
import {
  careerDraftProfile,
  draftedSeasons,
  draftFinish,
  draftReviewOptions,
  draftNeighbors,
  draftStandings,
  withCalderBars,
} from "./draft-comparison";

void test("draft finishes use ordinal labels including the teens", () => {
  assert.deepEqual([1, 2, 3, 7, 11, 12, 13, 21, null].map(draftFinish), [
    "1st",
    "2nd",
    "3rd",
    "7th",
    "11th",
    "12th",
    "13th",
    "21st",
    "—",
  ]);
});

void test("Calder bars share a zero baseline and distinguish zero from missing ratings", () => {
  const bars = (...ratings: (number | null)[]) =>
    withCalderBars(ratings.map((calderRating) => ({ calderRating }))).map(
      (row) => row.bar,
    );
  assert.deepEqual(
    bars(20, 40).map((bar) => bar?.width),
    [50, 100],
  );
  assert.deepEqual(bars(-10, 0, 30, null), [
    { left: 0, width: 25, zero: 25 },
    { left: 25, width: 0, zero: 25 },
    { left: 25, width: 75, zero: 25 },
    null,
  ]);
  assert.equal(bars(0)[0]?.width, 0);
  assert.deepEqual(bars(null), [null]);
});

void test("review prefers the current draft but history always excludes it", () => {
  const drafts = [{ id: "next" }, { id: "current" }, { id: "old" }];
  const initial = draftReviewOptions(drafts, "current", null);
  assert.equal(initial.reviewId, "current");
  assert.deepEqual(initial.pastDrafts, [drafts[0], drafts[2]]);
  const previous = draftReviewOptions(drafts, "current", "old");
  assert.equal(previous.reviewId, "old");
  assert.deepEqual(previous.pastDrafts, initial.pastDrafts);
  assert.equal(draftNeighbors(drafts, "old").newer?.id, "current");
  assert.deepEqual(
    draftReviewOptions(drafts, undefined, null).pastDrafts,
    drafts,
  );
  assert.equal(draftReviewOptions(drafts, "undrafted", null).reviewId, "next");
});

void test("season review opens the newest draft with a selection and skips empty, signing-only and future years", () => {
  const years = [2022, 2023, 2024, 2025, 2026].map((year) => ({
    year,
    id: String(year),
    calderRank: null,
  }));
  const picks = [
    { seasonId: "2022", playerId: "a", isSigning: false },
    { seasonId: "2023", playerId: "b", isSigning: true },
    { seasonId: "2025", playerId: "c", isSigning: false },
    { seasonId: "2025", playerId: "d", isSigning: false },
    { seasonId: "2026", playerId: null, isSigning: false },
  ];
  const results = draftedSeasons(years, picks);
  assert.deepEqual(
    results.map((row) => [row.year, row.pickCount]),
    [
      [2025, 2],
      [2022, 1],
    ],
  );
  assert.equal(draftNeighbors(results, "2025").older?.year, 2022);
  assert.deepEqual(draftedSeasons(years, []), []);
  assert.equal(years[0]?.year, 2022);
});

void test("career counts every selection, excluding signings and unfilled slots, in draft order", () => {
  const picks = [
    { seasonId: "old", playerId: "a", pick: "12", isSigning: false },
    { seasonId: "old", playerId: "b", pick: "3", isSigning: false },
    { seasonId: "old", playerId: "c", pick: "1", isSigning: true },
    { seasonId: "new", playerId: "a", pick: "8", isSigning: false },
    { seasonId: "new", playerId: "missing", pick: "0", isSigning: false },
    { seasonId: "future", playerId: null, pick: "1", isSigning: false },
  ];
  const profile = careerDraftProfile(picks, [
    { id: "a", fullName: "Alex", posGroup: "F" },
    { id: "b", fullName: "Blair", posGroup: "G" },
  ]);
  assert.deepEqual(profile, {
    drafts: 2,
    total: 4,
    unique: 3,
    openings: 2,
    repeat: [{ id: "a", name: "Alex", drafts: 2 }],
    positions: [
      { position: "F", count: 2, first: 1 },
      { position: "G", count: 1, first: 1 },
      { position: "Unknown", count: 1, first: 0 },
    ],
  });
  assert.equal(picks[0]?.pick, "12");
});

void test("season controls skip gaps and stop at the ends", () => {
  const years = [{ id: "2026" }, { id: "2024" }, { id: "2023" }];
  assert.deepEqual(draftNeighbors(years, "2024"), {
    older: years[2],
    newer: years[0],
  });
  assert.equal(draftNeighbors(years, "2026").newer, undefined);
  assert.equal(draftNeighbors(years, "2023").older, undefined);
  assert.deepEqual(draftNeighbors(years.slice(0, 1), "2026"), {
    older: undefined,
    newer: undefined,
  });
});

void test("weights finished drafts equally across league sizes, follows owners and shares ties", () => {
  const teams = ["a", "b", "c", "a2"].map((id) => ({
    id,
    ownerId: id[0]!,
    ownerFirstName: id[0]!,
    ownerLastName: null,
    name: null,
  }));
  const rows = draftStandings(
    [
      {
        complete: true,
        standings: [
          { teamId: "a", rank: 1 },
          { teamId: "b", rank: 2 },
          { teamId: "c", rank: 2 },
        ],
      },
      {
        complete: true,
        standings: [
          { teamId: "a2", rank: 2 },
          { teamId: "b", rank: 1 },
        ],
      },
      {
        complete: false,
        standings: [
          { teamId: "a2", rank: 1 },
          { teamId: "b", rank: 2 },
        ],
      },
      { complete: true, standings: [{ teamId: "c", rank: 1 }] },
      { complete: true },
    ],
    teams,
  );
  assert.deepEqual(
    rows.map(({ id, score, drafts }) => [id, score, drafts]),
    [
      ["b", 62.5, 2],
      ["a", 50, 2],
      ["c", 25, 1],
    ],
  );
  assert.deepEqual(
    draftStandings(
      [
        {
          complete: true,
          standings: teams
            .slice(0, 3)
            .map(({ id }) => ({ teamId: id, rank: 1 })),
        },
      ],
      teams,
    ).map((row) => row.rank),
    [1, 1, 1],
  );
});
