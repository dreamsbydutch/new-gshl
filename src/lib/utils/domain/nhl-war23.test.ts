import { test } from "node:test";
import assert from "node:assert/strict";
import snapshot from "../../data/nhl-current-talent.json";
import history from "../../data/nhl-conditional-talent.json";
import { parseConditionalNhlTalentArtifact } from "./nhl-conditional-talent";
import {
  parseNightlyTalent,
  currentTalentObservation,
  snapshotCurrentNhlTalent,
} from "./nhl-current-talent";
const artifact = parseConditionalNhlTalentArtifact(history);
const players = Object.fromEntries(
  snapshot.rows
    .filter((p) => p.position !== "D")
    .map((p) => [p.nhlPlayerId, { pos: p.position, value: 0.02 }]),
);
const input = (games: number) => ({
  ...snapshot,
  war23: { games, through: snapshot.through, players },
});
void test("selective projections require a complete matching snapshot", () => {
  assert.equal(parseNightlyTalent(input(671)), undefined);
  assert.equal(parseNightlyTalent(input(1345)), undefined);
  assert.equal(
    parseNightlyTalent({
      ...snapshot,
      war23: { ...input(672).war23, players: {} },
    }),
    undefined,
  );
});
void test("90 percent rate corrections at both schedule thresholds", () => {
  for (const id of [8470621, 8474593, 8470613]) {
    const row = snapshot.rows.find((p) => p.nhlPlayerId === id)!;
    const current = currentTalentObservation({ ...row, id: String(id) }, 2026)!;
    const rate = (games?: number) =>
      snapshotCurrentNhlTalent(
        artifact,
        id,
        2027,
        current,
        "war2",
        games ? parseNightlyTalent(input(games)) : undefined,
      ).ratePer60!;
    assert.equal(rate(672), rate(1007));
    assert.equal(rate(1008), rate(1344));
    const expected: [number, number] =
      id === 8470621
        ? [0.1263181047985718, 0.18458119651739058]
        : id === 8474593
          ? [0.20690098106852822, 0.3598547923313591]
          : [rate(), rate()];
    assert.ok(Math.abs(rate(672) - expected[0]) < 1e-12);
    assert.ok(Math.abs(rate(1008) - expected[1]) < 1e-12);
    const stale = { ...current, sourceHash: "stale" };
    const mismatch = snapshotCurrentNhlTalent(
      artifact,
      id,
      2027,
      stale,
      "war2",
      parseNightlyTalent(input(672)),
    );
    assert.equal(
      mismatch.ratePer60,
      snapshotCurrentNhlTalent(artifact, id, 2027, stale, "war2").ratePer60,
    );
  }
});
