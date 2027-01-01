import { test } from "node:test";
import assert from "node:assert/strict";
import { frozenPredictor } from "./war23-events";
import { SHOT_FEATURES } from "../../runtime/nhl-shot-quality";

void test("the frozen shot model loads and returns a probability", () => {
  const chance = frozenPredictor()({
    gameId: 1,
    eventId: 1,
    date: "2026-12-01",
    goal: 0,
    features: SHOT_FEATURES.map(() => 0),
  });
  assert.ok(chance > 0 && chance < 1);
});
