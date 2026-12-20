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

void test("23 players can swap on move four, but cannot overflow either tier or spend a fifth move", () => {
  const team = [...full, ...group("G", 10).slice(2)];
  assert.equal(arrangeRoster(team).reserves.length, 8);
  assert.equal(planMove(team, ids, 3, undefined, "G0"), null);
  assert.equal(planMove(team, ids, 3, "G2", "D0"), null);
  assert.equal(planMove(team, ids, 3, "G2"), null);
  const swapped = planMove(team, ids, 3, "G2", "G0");
  assert.deepEqual(swapped, [...ids.filter((id) => id !== "G0"), "G2"]);
  assert.equal(planMove(team, swapped, 4, "G0", "G2"), null);
});

void test("demotion and later promotion each work with a vacancy", () => {
  const short = planMove(full, ids, 0, undefined, "G1");
  assert.deepEqual(short, ids.slice(0, -1));
  assert.deepEqual(planMove(full, short, 1, "G1"), ids);
  assert.equal(planMove(full, short, 1, "unknown"), null);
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
