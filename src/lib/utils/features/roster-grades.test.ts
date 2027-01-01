import assert from "node:assert/strict";
import test from "node:test";
import { rosterGrades } from "./roster-grades";

void test("published grades rank across teams, preserve zero and prefer this season", () => {
  const grades = new Map(
    rosterGrades(
      [
        { playerId: "outside", overallRating: 94 },
        { playerId: "a", overallRating: "80" },
        { playerId: "d", overallRating: 0 },
      ],
      [
        { playerId: "a", overallRating: 90 },
        { playerId: "b", overallRating: 80 },
        { playerId: "outside-prior", overallRating: 85 },
      ],
    ).map((row) => [row.playerId, [row.overallRating, row.overallRk]]),
  );
  assert.deepEqual(grades.get("a"), [80, 3]);
  assert.deepEqual(grades.get("b"), [80, 3]);
  assert.deepEqual(grades.get("d"), [0, 5]);
});
