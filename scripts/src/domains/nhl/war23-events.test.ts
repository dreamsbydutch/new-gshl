import { test } from "node:test";
import assert from "node:assert/strict";
import { War23Events, frozenPredictor } from "./war23-events";
import { SHOT_FEATURES } from "../../runtime/nhl-shot-quality";
import type { GameValueData } from "./game-value-input";
import model from "../../../../src/lib/data/nhl-war23.json";
test("frozen model and production shot components stay separate", () => {
  const predict = frozenPredictor();
  const x = predict({
    gameId: 1,
    eventId: 1,
    date: "2026-12-01",
    goal: 0,
    features: SHOT_FEATURES.map(() => 0),
  });
  assert.ok(x > 0 && x < 1);
  const input = {
    gameId: 1,
    eligible: true,
    players: [
      { id: 1, seconds: 600 },
      { id: 2, seconds: 3600 },
    ],
    shots: [{ shooter: 1, goalie: 2, xg: 0.2, kind: "SHOT" }],
    stints: [],
    penalties: [],
  } as unknown as GameValueData;
  const events = new War23Events();
  events.add(input, { ...input, shots: [{ ...input.shots[0], xg: 0.1 }] }, []);
  const f = model.fits.F50.weights,
    g = model.fits.G75.weights;
  assert.ok(
    Math.abs(
      events.process(1, "F", 50)! -
        ((f.shots_rate * 60) / 160 +
          (f.ixg_rate * 12) / 210 -
          (f.finish_rate * 12) / 810),
    ) < 1e-12,
  );
  assert.ok(
    Math.abs(
      events.process(2, "G", 75)! -
        ((g.low * 0.1) / 451 + (g.quality * 0.1) / 40.09),
    ) < 1e-12,
  );
});
