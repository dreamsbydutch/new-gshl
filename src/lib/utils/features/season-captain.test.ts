import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerSplitStatLine } from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import {
  captainBonuses,
  captainInvestment,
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
void test("draft and salary reflect owner investment without stacking or counting signing slots", () => {
  const pick = {
    gshlTeamId: "a",
    playerId: "one",
    round: "1",
    isSigning: false,
  };
  const deal = {
    id: "deal",
    playerId: "one",
    ownerId: "owner",
    contractType: ["STANDARD" as const],
    contractSalary: 9_000_000,
    signingDate: "2024-06-01",
    startDate: "2024-06-01",
    expiryDate: "2026-04-19",
  };
  const investment = captainInvestment(
    "a",
    "owner",
    "2024-10-01",
    [
      pick,
      { ...pick, playerId: "two", round: 2 },
      { ...pick, playerId: "three", round: 3 },
      { ...pick, playerId: "signed", isSigning: true },
      { ...pick, playerId: "away", gshlTeamId: "b" },
    ],
    [
      deal,
      { ...deal, playerId: "signed", contractSalary: 7_250_000 },
      { ...deal, playerId: "max", contractSalary: 12_500_000 },
      { ...deal, playerId: "other", ownerId: "different" },
      { ...deal, playerId: "future", signingDate: "2025-01-01" },
    ],
  );
  assert.deepEqual(investment, {
    one: 12,
    two: 10,
    three: 8,
    signed: 7.25,
    max: 12,
  });
  assert.equal(
    captainCandidates(
      [split("one"), split("two")],
      players,
      2025,
      { one: 80, two: 80 },
      {},
      {},
      { investment: { two: 12 } },
    )[0]?.id,
    "two",
  );
});

void test("captain scoring ignores buyouts, missing signing dates, duplicate players and non-finite values", () => {
  const bonus = captainBonuses(
    new Map(),
    [
      {
        playerId: "buyout",
        ownerId: "owner",
        contractLength: 3,
        contractType: ["STANDARD"],
        expiryStatus: "Buyout",
        startDate: "2024-05-01",
        signingDate: "2024-04-20",
        expiryDate: "2027-04-19",
      },
      {
        playerId: "unsigned",
        ownerId: "owner",
        contractLength: 3,
        contractType: ["STANDARD"],
        startDate: "2024-05-01",
        signingDate: "",
        expiryDate: "2027-04-19",
      },
      {
        playerId: "multi",
        ownerId: "owner",
        contractLength: 2,
        contractType: ["STANDARD", "EXTENSION"],
        startDate: "2024-05-01",
        signingDate: "2024-04-20",
        expiryDate: "2026-04-19",
      },
    ],
    "owner",
    "2024-10-01",
  );
  assert.deepEqual(bonus, { multi: 1 });

  const candidates = captainCandidates(
    [split("one"), split("two")],
    [players[0]!, players[0]!, players[1]!],
    2025,
    { one: Number.NaN, two: 70 },
    { one: Number.NaN },
    {},
    { investment: { one: Number.POSITIVE_INFINITY } },
  );
  assert.deepEqual(
    candidates.map((row) => row.id),
    ["one", "two"],
  );
  assert.ok(candidates.every((row) => Number.isFinite(row.score)));
});
