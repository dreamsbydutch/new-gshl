import assert from "node:assert/strict";
import test from "node:test";
import { buildPickValues } from "./draft-pick-values";

void test("keepers and signing slots are excluded while completed picks retain their place in the pool", () => {
  const picks = [
    { round: "1", pick: "1", isSigning: false, playerId: "drafted" },
    { round: "1", pick: "2", isSigning: true, playerId: "signed" },
    { round: "1", pick: "3", isSigning: false },
  ];
  const available = [
    { id: "next", overallRating: 80 },
    { id: "replacement", overallRating: 40 },
  ];
  const players = [
    ...available,
    { id: "drafted", overallRating: 100 },
    { id: "signed", overallRating: 120 },
    { id: "keeper", overallRating: 130 },
  ];
  assert.deepEqual(
    buildPickValues(picks, available, players).map((row) => row.points),
    [800, 367],
  );
  assert.deepEqual(
    buildPickValues(picks, [], []).map((row) => row.points),
    [1000, 333],
  );
});

void test("the pool sets the endpoints and the historical curve prices the middle", () => {
  const picks = Array.from({ length: 20 }, (_, i) => ({
    round: "1",
    pick: String(i + 1),
    isSigning: false,
  }));
  const players = Array.from({ length: 21 }, (_, i) => ({
    id: String(i),
    overallRating: 100 - i * 2,
  }));
  const chart = (pool: typeof players) =>
    buildPickValues(picks, pool, pool).map((row) => row.points);
  const original = chart(players);
  const history = buildPickValues(picks, [], []);
  // The opening decile underperformed the contract-era trend.
  assert.ok(history[1]!.points < history[1]!.trendPoints);
  assert.ok(history[5]!.points < history[5]!.trendPoints);
  assert.ok(history[8]!.points > history[8]!.trendPoints);
  assert.ok(
    history.every(
      (row, index) => !index || row.points <= history[index - 1]!.points,
    ),
  );
  const change = (index: number, delta: number) =>
    players.map((p, i) =>
      i === index ? { ...p, overallRating: p.overallRating + delta } : p,
    );
  assert.deepEqual(chart(change(8, 1)), original);
  const strongerTop = chart(change(0, 20));
  assert.ok(strongerTop[8]! > original[8]!);
  assert.equal(strongerTop.at(-1), original.at(-1));
  const deeperClass = chart(change(19, 1));
  assert.equal(deeperClass[0], original[0]);
  assert.ok(deeperClass.at(-1)! > original.at(-1)!);
});
