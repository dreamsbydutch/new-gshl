import assert from "node:assert/strict";
import test from "node:test";
import { displayPositions } from "./player-positions";
import { normalizeLineupPositions } from "./lineup-optimizer";

void test("defense sides only change what is displayed", () => {
  const player = { nhlPos: ["D"], defenseSides: ["RD", "LD"] };
  assert.deepEqual(displayPositions(player), ["RD/LD"]);
  assert.deepEqual(player.nhlPos, ["D"]);
  assert.deepEqual(
    normalizeLineupPositions(player.nhlPos),
    normalizeLineupPositions(["D"]),
  );
});
void test("forwards, goalies and unresolved defensemen are unchanged", () => {
  assert.deepEqual(displayPositions({ nhlPos: ["C", "LW"] }), ["C", "LW"]);
  assert.deepEqual(displayPositions({ nhlPos: ["LW"], defenseSides: ["LD"] }), [
    "LW",
  ]);
  assert.deepEqual(displayPositions({ nhlPos: "D" }), ["D"]);
  assert.deepEqual(displayPositions({ nhlPos: ["D"], defenseSides: [] }), [
    "D",
  ]);
  assert.deepEqual(displayPositions({ nhlPos: null }), []);
});
