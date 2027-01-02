import { test } from "node:test";
import assert from "node:assert/strict";
import { frozenPredictor } from "./shot-model";
import { nonlinearShotFeatures } from "../../runtime/nhl-shot-nonlinear";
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

void test("shot features encode the shooting side and leave unknown context missing", () => {
  const shot = {
    gameId: 1,
    eventId: 1,
    date: "2025-02-01",
    goal: 0,
    features: SHOT_FEATURES.map((_, i) => Number(i === 0)),
    situation: "1451",
    shootingHome: true,
  };
  const context = (patch: object) =>
    nonlinearShotFeatures({ ...shot, ...patch }).slice(16);
  assert.deepEqual(context({}), [1, 5, 4, 1, 1]);
  assert.deepEqual(context({ shootingHome: false }), [0, 4, 5, 1, 1]);
  assert.ok(context({ situation: undefined }).every(Number.isNaN));
  assert.deepEqual(context({ situation: "9999" }), [1, NaN, NaN, NaN, NaN]);
  assert.throws(() => context({ features: [1] }), /Invalid/);
});
