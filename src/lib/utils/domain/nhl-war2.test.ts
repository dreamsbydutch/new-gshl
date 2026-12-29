import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import historyJson from "../../data/nhl-conditional-talent.json";
import current from "../../data/nhl-current-talent.json";
import production from "../../data/nhl-war2.json";
import {
  parseConditionalNhlTalentArtifact,
  predictConditionalNhlTalent,
} from "./nhl-conditional-talent";
import {
  currentTalentObservation,
  snapshotCurrentNhlTalent,
} from "./nhl-current-talent";
import { nhlWar } from "./nhl-war";
import { predictNhlWar2 } from "./nhl-war2";

const history = parseConditionalNhlTalentArtifact(historyJson);

function replay(path: string, column: string) {
  const [header, ...rows] = readFileSync("docs/product/war2/" + path, "utf8")
    .trim()
    .split(/\r?\n/);
  const index = header!.split(",").indexOf(column);
  return new Map(
    rows.map((row) => {
      const cells = row.split(",");
      return [Number(cells[0]), Number(cells[index])];
    }),
  );
}

void test("all preseason WAR 2.0 rates match the calibrated replay at published precision", () => {
  const hybrid = replay("forecast.csv", "hybrid_war60");
  const goalies = replay("goalies/forecast.csv", "mean3");
  assert.equal(hybrid.size, 893);
  assert.equal(goalies.size, 84);
  assert.equal(production.rows.length, hybrid.size);
  for (const [id, baseline] of hybrid) {
    const prediction = predictNhlWar2(history, id, 2027);
    assert.equal(prediction.position === "G", goalies.has(id));
    const actual = nhlWar(prediction.ratePer60);
    assert.ok(
      actual !== null &&
        Math.abs(actual - (goalies.get(id) ?? baseline)) < 5.01e-9,
      String(id),
    );
  }
});

void test("missing seasons preserve career estimates and unknowns remain unrated", () => {
  for (const p of history.profiles.filter((p) => p.latestAppearanceYear < 2026))
    assert.deepEqual(
      predictNhlWar2(history, p.nhlPlayerId, 2027),
      predictConditionalNhlTalent(history, p.nhlPlayerId, 2027),
    );
  assert.equal(predictNhlWar2(history, 1, 2027).ratePer60, null);
  assert.throws(() => predictNhlWar2(history, 1, 2028));
  assert.throws(() =>
    predictNhlWar2({ ...history, sourceSha256: "wrong" }, 1, 2027),
  );
});

void test("nightly observations update the frozen hybrid prior once", () => {
  const row = current.rows.find(
    (r) =>
      r.position === "G" &&
      production.rows.some((p) => p.nhlPlayerId === r.nhlPlayerId),
  )!;
  const observation = currentTalentObservation(
    { ...row, id: "canonical" },
    2026,
  )!;
  const prior = production.rows.find(
    (p) => p.nhlPlayerId === row.nhlPlayerId,
  )!.ratePer60;
  const snapshot = snapshotCurrentNhlTalent(
    history,
    row.nhlPlayerId,
    2027,
    observation,
    "war2",
  );
  assert.equal(snapshot.prediction.ratePer60, prior);
  assert.ok(snapshot.currentSeasonWeight > 0);
  assert.equal(
    snapshot.ratePer60,
    prior +
      snapshot.currentSeasonWeight *
        ((row.goalsAboveReplacement * 60) / row.minutes - prior),
  );
});
