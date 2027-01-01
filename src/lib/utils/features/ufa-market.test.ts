import assert from "node:assert/strict";
import test from "node:test";
import type { UfaFreeAgentView } from "@gshl-lib/types/ufa";
import {
  projectUfaPreview,
  selectUfaMarket,
  ufaMarketStats,
} from "./ufa-market";

const forward: UfaFreeAgentView = {
  id: "a",
  fullName: "Alex North",
  nhlTeam: "TOR",
  nhlTeamLogoUrl: null,
  positions: ["LW", "C"],
  displayPositions: ["LW", "C"],
  positionGroup: "F",
  salary: 100,
  nextContractExpiryStatus: "RFA",
  seasonRating: 0,
  currentRating: 80,
  stats: { GP: "10", G: "0" },
  affordableTerms: [1],
  existingOffer: null,
  canOffer: true,
  disabledReason: null,
};
const players: UfaFreeAgentView[] = [
  forward,
  {
    ...forward,
    id: "b",
    fullName: "Bob West",
    nhlTeam: "NYR",
    positions: ["D"],
    displayPositions: ["D"],
    positionGroup: "D",
    stats: null,
    salary: 300,
    affordableTerms: [],
  },
  {
    ...forward,
    id: "c",
    fullName: "Cam East",
    positions: ["G"],
    displayPositions: ["G"],
    positionGroup: "G",
  },
  {
    ...forward,
    id: "d",
    fullName: "Dan South",
    positions: ["RW"],
    displayPositions: ["RW"],
    stats: { GP: "12", G: "10" },
    salary: 200,
  },
];
const salary = { key: "salary", ascending: false } as const;
void test("skaters and goalies use separate pools and columns", () => {
  assert.deepEqual(
    selectUfaMarket(players, [], "", false, salary).map((p) => p.id),
    ["b", "d", "a"],
  );
  assert.deepEqual(
    selectUfaMarket(players, ["G"], "", false, salary).map((p) => p.id),
    ["c"],
  );
  assert.ok(ufaMarketStats(true).includes("GAA"));
  assert.ok(!ufaMarketStats(false).includes("GAA"));
});
void test("position, cap and search combine independently of future expiry status", () => {
  assert.deepEqual(
    selectUfaMarket(players, ["C", "LW", "D"], " tor ", true, salary),
    [forward],
  );
  assert.deepEqual(selectUfaMarket(players, [], "WEST", true, salary), []);
  assert.deepEqual(selectUfaMarket(players, [], "WEST", false, salary), [
    players[1],
  ]);
});
void test("numeric stats keep zeros and sort missing lines last in either direction without mutating input", () => {
  for (const ascending of [true, false]) {
    assert.deepEqual(
      selectUfaMarket(players, [], "", false, { key: "G", ascending }).map(
        (p) => p.id,
      ),
      ascending ? ["a", "d", "b"] : ["d", "a", "b"],
    );
  }
  assert.deepEqual(
    players.map((p) => p.id),
    ["a", "b", "c", "d"],
  );
});

void test("preview allows affordable term review without changing live eligibility", () => {
  const closed = { ...forward, canOffer: false, disabledReason: "Closed" };
  assert.equal(projectUfaPreview(closed).canOffer, true);
  assert.equal(
    projectUfaPreview({ ...closed, affordableTerms: [] }).canOffer,
    false,
  );
  assert.equal(closed.canOffer, false);
});
