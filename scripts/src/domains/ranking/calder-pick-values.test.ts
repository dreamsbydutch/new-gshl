import assert from "node:assert/strict";
import test from "node:test";
import { calderPickPoints } from "./calder-pick-values";

void test("Calder reconstructs a contract-era chart from prior NHL ratings and signing slots", () => {
  const seasons = [
    { id: "z", year: 2021 },
    { id: "a", year: 2022 },
  ];
  const picks = ["1", "2", "3"].map((pick, i) => ({
    seasonId: "a",
    pick,
    round: "1",
    playerId: String(i),
    isSigning: i === 2,
  }));
  const ratings = [100, 80, 120, 40].map((overallRating, i) => ({
    seasonId: "z",
    playerId: String(i),
    overallRating,
  }));
  const chart = calderPickPoints("a", seasons, picks, [
    ...ratings,
    { seasonId: "a", playerId: "0", overallRating: 999 },
  ]);
  assert.deepEqual(
    [...chart],
    [
      [1, 1051],
      [2, 535],
    ],
  );
  assert.equal(calderPickPoints("a", seasons, picks, []).get(1), 633);
  assert.equal(calderPickPoints("z", seasons, picks, ratings).size, 0);
});
