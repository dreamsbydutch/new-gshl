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
import { predictNhlWar21, predictNhlWar2 } from "./nhl-war2";

const history = parseConditionalNhlTalentArtifact(historyJson);

void test("WAR 2.2 applies 50% to goalie forecasts and 80% to skaters over the verified WAR 2.1 rates", () => {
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
    const prediction = predictNhlWar21(history, id, 2027);
    const projected = predictNhlWar2(history, id, 2027);
    const factor =
      before.position === "G"
        ? 0.9651258695994736
        : before.position === "D"
          ? 1.2666338651972735
          : 1.1044949488687674;
    const delta =
      before.position === "G" ? 0.12072193516847736 - 0.3011983245959406 : 0;
    const raw = prediction.ratePer60!;
    const strength = before.position === "G" ? 0.5 : 0.8;
    assert.ok(
      Math.abs(
        projected.ratePer60! -
          ((1 - strength) * raw + strength * factor * (raw + delta)),
      ) < 1e-12,
    );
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
      predictNhlWar21(history, p.nhlPlayerId, 2027),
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
  const multiplier = 0.2 + 0.8 * 1.1044949488687674;
  assert.ok(
    Math.abs(snapshot.prediction.ratePer60! - prior * multiplier) < 1e-12,
  );
  assert.ok(snapshot.currentSeasonWeight > 0);
  const raw =
    prior +
    snapshot.currentSeasonWeight *
      ((row.goalsAboveReplacement * 60) / row.minutes - prior);
  assert.ok(Math.abs(snapshot.ratePer60! - raw * multiplier) < 1e-12);
});

void test("goalies combine separate preseason and nightly references at the original minute weight", () => {
  const row = current.rows.find(
    (r) =>
      r.position === "G" &&
      production.rows.some((p) => p.nhlPlayerId === r.nhlPlayerId),
  )!;
  const observation = currentTalentObservation(
    { ...row, id: "canonical" },
    2026,
  )!;
  const forecast = predictNhlWar2(history, row.nhlPlayerId, 2027);
  const update = snapshotCurrentNhlTalent(
    history,
    row.nhlPlayerId,
    2027,
    observation,
    "war2",
  );
  const raw = (row.goalsAboveReplacement * 60) / row.minutes;
  const adjusted =
    0.5 * raw +
    0.5 *
      0.9651258695994736 *
      (raw + 0.12072193516847736 - current.goalieSavingPer60);
  assert.ok(update.currentSeasonWeight > 0);
  assert.ok(
    Math.abs(
      update.ratePer60! -
        (forecast.ratePer60! +
          update.currentSeasonWeight * (adjusted - forecast.ratePer60!)),
    ) < 1e-12,
  );
  const mismatch = snapshotCurrentNhlTalent(
    history,
    row.nhlPlayerId,
    2027,
    { ...observation, sourceHash: "different" },
    "war2",
  );
  assert.equal(mismatch.ratePer60, forecast.ratePer60);
  assert.equal(mismatch.currentSeasonWeight, 0);
});
