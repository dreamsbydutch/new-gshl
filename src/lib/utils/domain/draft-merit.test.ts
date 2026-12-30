import assert from "node:assert/strict";
import test from "node:test";
import {
  draftMerit,
  publishedPickRatings,
  scoreDraftPicks,
  slotExpectations,
} from "./draft-merit";

void test("a run of late hits cannot make the same production worth less later", () => {
  const totals = [20, 0, 5, 5, 80, 60, 0, -20];
  const curve = slotExpectations(totals, 2);
  assert.equal(curve.length, totals.length);
  assert(curve.every((x, i) => i === 0 || x <= curve[i - 1]!));
  const merit = draftMerit(
    totals.map((total, i) => ({ pick: i + 1, total, retained: total })),
    2,
  );
  assert(merit.get(4)! >= merit.get(3)!);
  assert(merit.get(7)! >= merit.get(2)!);
  const ties = draftMerit(
    totals.map((_, i) => ({ pick: i + 1, total: 0.1, retained: 0 })),
    2,
  );
  assert.deepEqual([...new Set(ties.values())], [50]);
  assert.deepEqual(slotExpectations([10, 8, 6, 4, 2], 2), [8, 7, 6, 5, 4]);
});

void test("pick scores use the full regular season pool before filtering the owner", () => {
  const picks = ["a", "b", "c", "d"].map((playerId, i) => ({
    _id: "pick" + i,
    playerId,
    gshlTeamId: i % 2 ? "away" : "home",
    pick: i + 1,
    isSigning: i === 3,
  }));
  const totals = picks.map((p, i) => ({
    playerId: p.playerId,
    seasonType: i === 2 ? "PO" : "RS",
    Rating: [10, 10, 500, 200][i],
  }));
  const splits = [
    { playerId: "a", seasonType: "RS", gshlTeamId: "home", Rating: 10 },
  ];
  const scores = scoreDraftPicks(picks, totals, splits, new Map(), 2);
  assert.equal(scores.length, 3);
  assert(scores[0]!.merit > scores[1]!.merit);
  assert.equal(scores[2]!.total, 0);
  const published = (scores[0]!.merit + scores[2]!.merit) / 2;
  const result = publishedPickRatings(scores, ["home"], published);
  assert.deepEqual([...result!.keys()], ["pick0", "pick2"]);
  assert.equal(
    publishedPickRatings(scores, ["home"], published + 1),
    undefined,
  );
  assert.equal(publishedPickRatings(scores, ["home"], null), undefined);
  const disputed = [
    ...picks,
    { ...picks[0]!, playerId: "other", _id: "other" },
  ];
  assert.equal(
    scoreDraftPicks(disputed, totals, splits, new Map(), 2).length,
    2,
  );
  assert.deepEqual(
    scoreDraftPicks(
      disputed,
      totals,
      splits,
      new Map([["home", new Set(["a"])]]),
      2,
    ),
    scores,
  );
});
