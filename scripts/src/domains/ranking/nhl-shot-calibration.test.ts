import assert from "node:assert/strict";
import test from "node:test";
import { extractShotTrainingRows } from "../nhl/game-value-input";
import { gameFixture } from "../nhl/game-value-fixtures";

test("official extractor retains admitted shot situation codes without changing features", () => {
  const fixture = gameFixture();
  const original = extractShotTrainingRows(fixture.sources.pbp);
  assert.ok(original.length > 0);
  assert.ok(original.every((row) => row.situation === "1551"));
  const changed = structuredClone(fixture.sources.pbp);
  for (const play of changed.plays) play.situationCode = "1331";
  const threes = extractShotTrainingRows(changed);
  assert.ok(threes.every((row) => row.situation === "1331"));
  assert.deepEqual(
    threes.map((row) => row.features),
    original.map((row) => row.features),
  );
  assert.ok(
    fixture.sources.pbp.plays.every((play) => play.situationCode === "1551"),
  );
});
