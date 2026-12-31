import {
  DRAFT_ROSTER_LINEUP_SLOTS as slots,
  DRAFT_ROSTER_BENCH_WEIGHT as bench,
} from "./draft-roster-board";
import assert from "node:assert/strict";
import test from "node:test";
import type { LineupCandidate, RosterPosition } from "@gshl-types";
import { generateLineupAssignments } from "./draft-admin";

function candidate(
  id: string,
  overallRating: number,
  nhlPos: RosterPosition[],
  lineupPos: RosterPosition | null,
): LineupCandidate {
  return {
    id,
    overallRating,
    nhlPos,
    lineupPos,
  };
}

void test("regenerates the whole lineup after a stronger player is drafted", () => {
  const assignments = generateLineupAssignments([
    candidate("drafted-center", 95, ["C"], "BN"),
    candidate("starting-center", 90, ["C"], "C"),
    candidate("displaced-center", 80, ["C"], "C"),
    candidate("injured-center", 99, ["C"], "IR"),
  ]);
  const lineupByPlayerId = new Map(
    assignments.map((assignment) => [
      assignment.playerId,
      assignment.lineupPos,
    ]),
  );

  assert.equal(lineupByPlayerId.get("drafted-center"), "C");
  assert.equal(lineupByPlayerId.get("starting-center"), "C");
  assert.equal(lineupByPlayerId.get("displaced-center"), "Util");
  assert.equal(lineupByPlayerId.get("injured-center"), "IR");
});

void test("optimizes multi-position players across the tiered lineup", () => {
  const assignments = generateLineupAssignments([
    candidate("dual-star", 100, ["LW", "C"], null),
    candidate("left-wing", 99, ["LW"], null),
    candidate("center", 10, ["C"], null),
  ]);
  const lineupByPlayerId = new Map(
    assignments.map((assignment) => [
      assignment.playerId,
      assignment.lineupPos,
    ]),
  );

  assert.equal(lineupByPlayerId.get("dual-star"), "C");
  assert.equal(lineupByPlayerId.get("left-wing"), "LW");
  assert.equal(lineupByPlayerId.get("center"), "C");
});

void test("weighted scores match exhaustive assignment across seeded mixed pools", () => {
  let seed = 901;
  const next = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const options: RosterPosition[][] = [
    ["LW", "C"],
    ["RW"],
    ["D"],
    ["G"],
    ["C"],
    ["RW", "C"],
  ];
  for (let sample = 0; sample < 60; sample++) {
    const pool = Array.from({ length: 6 }, (_, i) =>
      candidate(String(i), next(12) - 2, options[next(options.length)]!, null),
    );
    let best = 0;
    function visit(i: number, mask: number, score: number) {
      if (i === pool.length) {
        best = Math.max(best, score);
        return;
      }
      visit(i + 1, mask, score);
      const p = pool[i]!;
      slots.forEach((slot, j) => {
        if (
          !(mask & (1 << j)) &&
          p.nhlPos.some((pos) => slot.eligible.includes(pos))
        )
          visit(
            i + 1,
            mask | (1 << j),
            score + p.overallRating! * (slot.weight - bench),
          );
      });
    }
    visit(0, 0, 0);
    const assignments = generateLineupAssignments(pool);
    assert.deepEqual(
      assignments,
      generateLineupAssignments([...pool].reverse()),
    );
    const remaining = [...slots];
    let actual = 0;
    for (const a of assignments) {
      if (a.lineupPos === "BN") continue;
      const index = remaining.findIndex((s) => s.position === a.lineupPos);
      assert.ok(index >= 0);
      const slot = remaining.splice(index, 1)[0]!;
      const player = pool[Number(a.playerId)]!;
      assert.ok(player.nhlPos.some((pos) => slot.eligible.includes(pos)));
      actual += player.overallRating! * (slot.weight - bench);
    }
    assert.ok(Math.abs(best - actual) < 1e-8);
  }
});
