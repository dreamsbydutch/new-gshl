import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerPosition } from "@gshl-types";
import { appearanceLimits, arrangeRoster, planMove } from "./best-ball-roster";

function group(pos: PlayerPosition, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: pos + i,
    nhlPos: [pos],
  }));
}
const full = [
  ...group("C", 3),
  ...group("LW", 3),
  ...group("RW", 3),
  ...group("D", 4),
  ...group("G", 2),
];
const ids = full.map((p) => p.id);

void test("a dual-position player moves to the wing to make room for a third center", () => {
  const roster = arrangeRoster([
    { id: "flex", nhlPos: ["C", "LW"] as PlayerPosition[] },
    ...group("C", 3),
  ]);
  assert.equal(roster.reserves.length, 0);
  assert.equal(
    roster.main.find((slot) => slot.player?.id === "flex")?.position,
    "LW",
  );
  assert.equal(roster.main.filter((slot) => slot.player).length, 4);
});

const team = [...full, ...group("D", 12).slice(4)];
void test("one through four pairs are exchanged together within the remaining budget", () => {
  assert.equal(arrangeRoster(team).reserves.length, 8);
  for (let count = 1; count <= 4; count++) {
    const up = team.slice(15, 15 + count).map((p) => p.id);
    const down = full.slice(9, 9 + count).map((p) => p.id);
    const before = [...ids];
    const result = planMove(team, ids, 4 - count, up, down);
    assert.deepEqual(result, [
      ...ids.filter((id) => !down.includes(id)),
      ...up,
    ]);
    assert.equal(planMove(team, ids, 5 - count, up, down), null);
    assert.deepEqual(ids, before);
  }
});

void test("rejects partial, duplicate, wrong-tier and invalid exchanges even with vacancies", () => {
  const short = team.filter((p) => p.id !== "G1" && p.id !== "D11");
  const current = ids.filter((id) => id !== "G1");
  for (const [up, down] of [
    [[], []],
    [["D4"], []],
    [[], ["D0"]],
    [["D4", "D5"], ["D0"]],
    [
      ["D4", "D4"],
      ["D0", "D1"],
    ],
    [
      ["D4", "D5"],
      ["D0", "D0"],
    ],
    [["D0"], ["D0"]],
    [["D4"], ["D5"]],
    [["missing"], ["D0"]],
    [
      ["D4", "D5"],
      ["D0", "G0"],
    ],
    [
      ["D4", "D5", "D6", "D7", "D8"],
      ["D0", "D1", "D2", "D3", "C0"],
    ],
  ] as const)
    assert.equal(planMove(short, current, 0, up, down), null);
});

void test("validates the entire swap without requiring pairwise position matches", () => {
  const mixed = [...full, ...group("G", 3).slice(2), ...group("C", 4).slice(3)];
  assert.ok(planMove(mixed, ids, 2, ["G2", "C3"], ["C0", "G0"]));
});

void test("appearance ceilings follow NHL game days, including extended matchups", () => {
  assert.deepEqual(appearanceLimits(7), {
    Skaters: 45,
    C: 14,
    LW: 12,
    RW: 12,
    D: 18,
  });
  assert.deepEqual(appearanceLimits(10), {
    Skaters: 65,
    C: 20,
    LW: 17,
    RW: 17,
    D: 26,
  });
});
