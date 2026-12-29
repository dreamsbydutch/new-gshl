import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import historyJson from "../../data/nhl-conditional-talent.json";
import current from "../../data/nhl-current-talent.json";
import baseline from "../../data/nhl-war2.json";
import production from "../../data/nhl-war21.json";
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

void test("WAR 2.1 matches the recalibrated forward blend and retains all other rates", () => {
  const [header, ...rows] = readFileSync(
    "docs/product/war21/forecast.csv",
    "utf8",
  )
    .trim()
    .split(/\r?\n/);
  const columns = header!.split(",");
  const previous = new Map(baseline.rows.map((r) => [r.nhlPlayerId, r]));
  assert.equal(production.sourceSha256, baseline.sourceSha256);
  assert.equal(rows.length, 893);
  assert.equal(production.rows.length, rows.length);
  let forwards = 0;
  for (const row of rows) {
    const cells = row.split(",");
    const id = Number(cells[0]);
    const before = previous.get(id)!;
    assert.equal(before.position, cells[1]);
    previous.delete(id);
    const prediction = predictNhlWar2(history, id, 2027);
    assert.equal(prediction.position, before.position);
    const actual = nhlWar(prediction.ratePer60)!;
    const rate = (column: string) =>
      Number(cells[columns.indexOf(column + "_war60")]);
    assert.ok(
      Math.abs(actual - rate("forward_split_blend")) < 5.01e-9,
      String(id),
    );
    if (before.position === "F") {
      forwards++;
      assert.ok(
        Math.abs(actual - (rate("recenter") + rate("v21")) / 2) < 5.01e-9,
        String(id),
      );
    } else assert.equal(prediction.ratePer60, before.ratePer60);
  }
  assert.equal(previous.size, 0);
  assert.equal(forwards, 526);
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

void test("nightly observations update the blended forward prior once", () => {
  const row = current.rows.find(
    (r) =>
      r.position === "F" &&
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
