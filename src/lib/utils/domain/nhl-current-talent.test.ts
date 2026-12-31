import assert from "node:assert/strict";
import { test } from "node:test";
import promoted from "../../data/nhl-conditional-talent.json";
import {
  parseConditionalNhlTalentArtifact,
  predictConditionalNhlTalent,
} from "./nhl-conditional-talent";
import {
  currentTalentObservation,
  parseNightlyTalent,
  snapshotCurrentNhlTalent,
} from "./nhl-current-talent";
import reviewed from "../../data/nhl-current-talent.json";
import type { NhlContractTalentSeason } from "../../types/nhl-contract-talent";

const artifact = parseConditionalNhlTalentArtifact(promoted);
void test("reviewed measurements respect the season, position and newer live evidence", () => {
  assert.equal(
    new Set(reviewed.rows.map((r) => r.nhlPlayerId)).size,
    reviewed.rows.length,
  );
  for (const r of reviewed.rows) {
    const player = { ...r, id: "canonical" };
    const season = reviewed.seasonStartYear;
    const saved = currentTalentObservation(player, season)!;
    assert.equal(saved.goalsAboveReplacement, r.goalsAboveReplacement);
    assert.equal(currentTalentObservation(player, season + 1), undefined);
    assert.equal(
      currentTalentObservation({ ...player, position: "other" }, season),
      undefined,
    );
    const newer = { ...saved, sourceFetchedAt: reviewed.sourceFetchedAt + 1 };
    assert.equal(currentTalentObservation(player, season, newer), newer);
    assert.deepEqual(
      currentTalentObservation(player, season, {
        ...newer,
        qualification: "provisional",
      }),
      saved,
    );
    assert.deepEqual(
      currentTalentObservation(player, season, { ...newer, playerId: "other" }),
      saved,
    );
  }
});
const profile = artifact.profiles.find(
  (p) =>
    p.position === "F" && p.observations.at(-1)?.year === artifact.cutoffYear,
)!;
const year = artifact.cutoffYear + 1;
const id = profile.nhlPlayerId;
const prior = predictConditionalNhlTalent(artifact, id, year);
function row(
  minutes = 600,
  rate = prior.ratePer60! + 0.5,
): NhlContractTalentSeason & { nhlPlayerId: number | null } {
  return {
    playerId: "canonical-player",
    nhlPlayerId: id,
    seasonStartYear: year - 1,
    position: "F",
    games: 30,
    minutes,
    teamGames: null,
    goalsAboveReplacement: (rate * minutes) / 60,
    qualification: "ranked",
    complete: false,
    modelVersion: "nhl-hockey-overall-reviewed-v1",
    sourceFetchedAt: 12345,
  };
}

void test("no current play preserves the career forecast and its aging exactly", () => {
  const snapshot = snapshotCurrentNhlTalent(artifact, id, year);
  assert.equal(snapshot.ratePer60, prior.ratePer60);
  assert.equal(snapshot.currentSeasonWeight, 0);
  assert.equal(snapshot.basis, "preseason-only");
  assert.equal(snapshot.status, prior.status);
  assert.deepEqual(snapshot.prediction, prior);
});

void test("current play updates in goal units, with sample-dependent shrinkage", () => {
  const short = snapshotCurrentNhlTalent(artifact, id, year, row(60));
  const long = snapshotCurrentNhlTalent(artifact, id, year, row(1200));
  assert.ok(short.ratePer60! > prior.ratePer60!);
  assert.ok(long.ratePer60! > short.ratePer60!);
  assert.ok(long.ratePer60! < prior.ratePer60! + 0.5);
  const ref = artifact.references.find((r) => r.position === "F")!;
  const variance = prior.latentStandardDeviation! ** 2;
  const gain =
    (ref.rateSignalWeight * variance) /
    (variance + ref.observationNoise / 1200);
  assert.equal(long.currentSeasonWeight, gain);
  assert.equal(long.ratePer60, prior.ratePer60! + gain * 0.5);
  assert.equal(long.currentMinutes, 1200);
  assert.equal(long.sourceFetchedAt, 12345);
  assert.equal(long.status, "qualified");
});

void test("bad play lowers ability; missing and provisional play supply no zero observation", () => {
  const poor = snapshotCurrentNhlTalent(artifact, id, year, row(600, -1));
  assert.ok(poor.ratePer60! < prior.ratePer60!);
  for (const missing of [
    { ...row(), goalsAboveReplacement: null },
    { ...row(), qualification: "provisional" },
    { ...row(), modelVersion: "other" },
    { ...row(), minutes: 0 },
  ]) {
    const result = snapshotCurrentNhlTalent(artifact, id, year, missing);
    assert.equal(result.ratePer60, prior.ratePer60);
    assert.equal(result.basis, "current-unrated");
    assert.equal(result.currentSeasonWeight, 0);
  }
});

void test("cumulative snapshots never compound repeated evidence or mutate inputs", () => {
  const current = Object.freeze(row());
  const first = snapshotCurrentNhlTalent(artifact, id, year, current);
  assert.deepEqual(
    snapshotCurrentNhlTalent(artifact, id, year, current),
    first,
  );
  assert.ok(Object.isFrozen(artifact));
  assert.equal(profile.observations.at(-1)?.year, year - 1);
});

void test("rookies require a genuine measurement and retain a limited-history flag", () => {
  const rookie = 99999999;
  assert.equal(
    snapshotCurrentNhlTalent(artifact, rookie, year).ratePer60,
    null,
  );
  const current = { ...row(), nhlPlayerId: rookie };
  const snapshot = snapshotCurrentNhlTalent(artifact, rookie, year, current);
  assert.ok(Number.isFinite(snapshot.ratePer60));
  assert.equal(snapshot.status, "limited-history");
  assert.equal(snapshot.prediction.measuredSeasons, 0);
});

void test("forwards, defenders and goalies use their own learned noise and career uncertainty", () => {
  for (const position of ["F", "D", "G"] as const) {
    const person = artifact.profiles.find(
      (p) =>
        p.position === position &&
        p.observations.at(-1)?.year === artifact.cutoffYear,
    )!;
    const baseline = predictConditionalNhlTalent(
      artifact,
      person.nhlPlayerId,
      year,
    );
    const ref = artifact.references.find((r) => r.position === position)!;
    const current = {
      ...row(900, baseline.ratePer60! + 1),
      nhlPlayerId: person.nhlPlayerId,
      position,
    };
    const snapshot = snapshotCurrentNhlTalent(
      artifact,
      person.nhlPlayerId,
      year,
      current,
    );
    const variance = baseline.latentStandardDeviation! ** 2;
    const expectedGain =
      (ref.rateSignalWeight * variance) /
      (variance + ref.observationNoise / 900);
    assert.ok(
      Math.abs(snapshot.ratePer60! - baseline.ratePer60! - expectedGain) <
        1e-12,
    );
    assert.equal(snapshot.status, "qualified");
  }
});

void test("rejects stale references, incompatible identities, future rows and invalid samples", () => {
  assert.throws(
    () => snapshotCurrentNhlTalent(artifact, id, year + 1),
    /preseason/,
  );
  for (const bad of [
    { ...row(), nhlPlayerId: id + 1 },
    { ...row(), seasonStartYear: year },
    { ...row(), position: "D" as const },
    { ...row(), minutes: -1 },
    { ...row(), goalsAboveReplacement: NaN },
    { ...row(), games: 0 },
  ])
    assert.throws(
      () => snapshotCurrentNhlTalent(artifact, id, year, bad),
      /scope/,
    );
});

void test("nightly data must be complete, compatible and at least as recent as the bundle", () => {
  const next = { ...reviewed, sourceFetchedAt: reviewed.sourceFetchedAt + 1 };
  const snapshot = parseNightlyTalent(next);
  assert.ok(snapshot);
  const player = { ...next.rows[0]!, id: "canonical" };
  assert.equal(
    currentTalentObservation(player, 2026, undefined, snapshot)
      ?.sourceFetchedAt,
    next.sourceFetchedAt,
  );
  const changed = {
    ...next,
    rows: [{ ...player, nhlPlayerId: 99999999 }, ...next.rows.slice(1)],
  };
  assert.ok(
    parseNightlyTalent({ ...changed, unrankedIds: [player.nhlPlayerId] }),
  );
  for (const bad of [
    { ...next, unrankedIds: [player.nhlPlayerId] },
    null,
    { ...next, through: "2026-12-27" },
    { ...next, modelVersion: "other" },
    ...[
      { games: 999 },
      { minutes: player.games * 66 },
      { nhlPlayerId: 99999999 },
    ].map((change) => ({
      ...next,
      rows: [{ ...player, ...change }, ...next.rows.slice(1)],
    })),
    { ...next, rows: next.rows.slice(1) },
    { ...next, rows: [...next.rows, player] },
  ]) {
    assert.equal(parseNightlyTalent(bad), undefined);
  }
});
