import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerSplitStatLine } from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import { captainCandidates, eligibleCaptain } from "./season-captain";
const players = [
  { id: "one", fullName: "Sidney Crosby" },
  { id: "two", fullName: "Other Skater" },
];
function split(playerId: string, overrides: Partial<PlayerSplitStatLine> = {}) {
  return {
    playerId,
    posGroup: "F",
    GP: "50",
    Rating: 72,
    days: "110",
    ADD: "0",
    lastRosterDate: "2025-03-10",
    seasonType: "RS",
    ...overrides,
  } as PlayerSplitStatLine;
}
const talent = { one: 82, two: 81 };
void test("leadership helps a rostered skater even when injured", () => {
  const rank = (row: PlayerSplitStatLine) =>
    captainCandidates([split("two"), row], players, 2025, talent);
  assert.equal(rank(split("one"))[0]?.role, "C");
  assert.equal(
    rank(split("one", { days: "57", Rating: 44, GP: "0" }))[0]?.id,
    "one",
  );
  assert.equal(rank(split("one", { posGroup: "G" })).length, 1);
  assert.equal(
    rank(split("one", { lastRosterDate: "2025-03-09" }))[0]?.id,
    "two",
  );
  assert.equal(
    rank(split("one", { days: "23", lastRosterDate: null })).length,
    1,
  );
});
void test("the final roster includes postseason replacements and excludes players traded away", () => {
  const rows = [
    split("one"),
    split("two"),
    split("two", {
      seasonType: "PO",
      days: "12",
      lastRosterDate: "2025-03-22",
    }),
  ];
  assert.deepEqual(
    captainCandidates(rows, players, 2025, talent).map((x) => x.id),
    ["two"],
  );
});
void test("a team drop disqualifies even after a return, other clubs' drops do not", () => {
  const move = (
    kind: PlayerTransaction["kind"],
    id: string,
    date = "2025-01-01",
  ) => ({ kind, teams: [{ id }], date }) as PlayerTransaction;
  const candidate = { last: "2025-03-10", adds: 1 };
  assert.equal(
    eligibleCaptain("a", [move("drop", "a"), move("add", "a")], candidate),
    false,
  );
  assert.equal(
    eligibleCaptain("a", [move("drop", "b"), move("trade", "a")], candidate),
    true,
  );
  assert.equal(
    eligibleCaptain("a", [move("trade", "a", "2025-03-11")], candidate),
    false,
  );
  assert.equal(eligibleCaptain("a", [], { ...candidate, adds: 2 }), false);
});

void test("longevity can break a close race but cannot overwhelm stronger leadership", () => {
  const players = [
    { id: "one", fullName: "First Skater" },
    { id: "two", fullName: "Second Skater" },
  ];
  const rows = [split("one"), split("two", { Rating: 70 })];
  assert.equal(captainCandidates(rows, players, 2025, talent)[0]?.id, "one");
  assert.equal(
    captainCandidates(rows, players, 2025, talent, { two: 2 })[0]?.id,
    "two",
  );
  assert.equal(
    captainCandidates(
      rows,
      [{ id: "one", fullName: "Sidney Crosby" }, players[1]!],
      2025,
      talent,
      { two: 4 },
    )[0]?.id,
    "one",
  );
});

void test("prior talent beats a breakout year and the order ignores current performance", () => {
  const rank = (rating: string, games: string) =>
    captainCandidates(
      [split("one", { Rating: Number(rating), GP: games }), split("two")],
      players,
      2025,
      { one: 72, two: 90 },
    );
  assert.equal(rank("99", "82")[0]?.id, "two");
  assert.deepEqual(rank("99", "82"), rank("20", "0"));
});
void test("late acquisitions can only replace a departed opener after a substantial stay", () => {
  const rank = (days: string) =>
    captainCandidates(
      [split("one"), split("two", { days })],
      players,
      2025,
      { one: 60 },
      {},
      { two: 98 },
    );
  assert.deepEqual(
    rank("80").map((row) => row.id),
    ["one", "two"],
  );
  assert.deepEqual(
    rank("20").map((row) => row.id),
    ["one"],
  );
  assert.deepEqual(
    captainCandidates(
      [split("one", { lastRosterDate: "2025-01-10" }), split("two")],
      players,
      2025,
      { one: 89 },
      {},
      { two: 75 },
    ).map((row) => row.id),
    ["two"],
  );
});

void test("an eligible returning captain wins a tie but yields to a clear preseason advantage", () => {
  const skaters = [
    { id: "one", fullName: "Zed" },
    { id: "two", fullName: "Alex" },
  ];
  const rank = (value: number, previousCaptainId?: string) =>
    captainCandidates(
      [split("one"), split("two")],
      skaters,
      2025,
      { one: 80, two: value },
      {},
      {},
      { previousCaptainId },
    );
  assert.equal(rank(88, "one")[0]?.id, "one");
  assert.equal(rank(88.01, "one")[0]?.id, "two");
  assert.equal(rank(81)[0]?.id, "two");
  const departed = captainCandidates(
    [split("one", { lastRosterDate: "2025-02-01" }), split("two")],
    skaters,
    2025,
    talent,
    {},
    {},
    { previousCaptainId: "one" },
  );
  assert.equal(departed[0]?.id, "two");
});
