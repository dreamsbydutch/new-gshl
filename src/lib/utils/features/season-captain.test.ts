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
    Rating: "72",
    days: "110",
    ADD: "0",
    lastRosterDate: "2025-03-10",
    seasonType: "RS",
    ...overrides,
  } as PlayerSplitStatLine;
}
void test("season-specific NHL leadership helps an equally effective skater, but tenure and performance matter", () => {
  const rank = (row: PlayerSplitStatLine) =>
    captainCandidates([split("two"), row], players, 2025);
  assert.equal(rank(split("one"))[0]?.role, "C");
  assert.equal(rank(split("one", { days: "57", Rating: "44" }))[0]?.id, "two");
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
    captainCandidates(rows, players, 2025).map((x) => x.id),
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
