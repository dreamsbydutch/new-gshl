import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerSplitStatLine } from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import {
  captainBonuses,
  openingTalent,
  nextCaptainTenure,
  captainCandidates,
  eligibleCaptain,
} from "./season-captain";
const players = [
  { id: "one", fullName: "Sidney Crosby" },
  { id: "two", fullName: "Other Skater" },
];
function split(playerId: string, overrides: Partial<PlayerSplitStatLine> = {}) {
  return {
    playerId,
    posGroup: "F",
    GP: "50",
    Rating: "72",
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
    rank(split("one", { days: "57", Rating: "44", GP: "0" }))[0]?.id,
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

void test("returning players earn up to two seasons of credit, with no credit for brief stays or departures", () => {
  const first = nextCaptainTenure([split("one"), split("two")], new Map());
  assert.equal(first.get("one"), 1);
  const second = nextCaptainTenure(
    [
      split("one"),
      split("two", { days: "8" }),
      split("left", { days: "90", lastRosterDate: "2025-01-10" }),
    ],
    first,
  );
  assert.deepEqual([...second], [["one", 2]]);
  const third = nextCaptainTenure([split("one"), split("two")], second);
  assert.equal(third.get("one"), 2);
  assert.equal(third.get("two"), 1);
});

void test("opening-day deals add one or two points without stacking or crediting other owners", () => {
  const contract = {
    playerId: "one",
    ownerId: "owner",
    contractLength: 3,
    contractType: ["STANDARD" as const],
    startDate: "2024-05-01",
    signingDate: "2024-04-20",
    expiryDate: "2027-04-19",
  };
  const bonus = captainBonuses(
    new Map([["one", 2]]),
    [
      contract,
      contract,
      {
        ...contract,
        playerId: "two",
        contractLength: 2,
        contractType: ["EXTENSION"],
      },
      { ...contract, playerId: "other", ownerId: "elsewhere" },
      { ...contract, playerId: "future", signingDate: "2025-03-01" },
      { ...contract, playerId: "expired", expiryDate: "2024-04-20" },
      { ...contract, playerId: "short", contractLength: 1 },
    ],
    "owner",
    "2024-10-01",
  );
  assert.deepEqual(bonus, { one: 4, two: 1 });
});

void test("longevity can break a close race but cannot overwhelm stronger leadership", () => {
  const players = [
    { id: "one", fullName: "First Skater" },
    { id: "two", fullName: "Second Skater" },
  ];
  const rows = [split("one"), split("two", { Rating: "70" })];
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
      [split("one", { Rating: rating, GP: games }), split("two")],
      players,
      2025,
      { one: 72, two: 90 },
    );
  assert.equal(rank("99", "82")[0]?.id, "two");
  assert.deepEqual(rank("99", "82"), rank("20", "0"));
});
void test("opening rosters take precedence over draft assignments, scoped to each team", () => {
  const opener = { gshlTeamId: "a", playerId: "one" };
  const draft = [
    { gshlTeamId: "a", playerId: "two" },
    { gshlTeamId: "b", playerId: "three" },
  ];
  const ratings = new Map([
    ["one", 83],
    ["two", 88],
  ]);
  assert.deepEqual(openingTalent("a", [opener], draft, ratings), { one: 83 });
  assert.deepEqual(openingTalent("a", [], draft, ratings), { two: 88 });
  assert.deepEqual(openingTalent("b", [opener], draft, ratings), {
    three: null,
  });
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
