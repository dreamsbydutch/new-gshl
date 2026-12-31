import assert from "node:assert/strict";
import test from "node:test";
import { supersededPlayerWeeks } from "./superseded-player-weeks";

const key = { seasonId: "s", weekId: "w", gshlTeamId: "a", playerId: "p" };
const old = {
  ...key,
  id: "day",
  GP: "",
  GS: "",
  lineupAccountingFinalized: false,
};
const week = {
  ...key,
  id: "week",
  _id: "week",
  days: "1",
  GP: "0",
  GS: "0",
  Rating: 0,
};

test("a drop can retire only the unsupported provisional week", () => {
  assert.deepEqual(supersededPlayerWeeks([old], [], [week]), [week]);
  assert.deepEqual(
    supersededPlayerWeeks([{ ...old, ADD: "1" }], [], [{ ...week, ADD: "1" }]),
    [{ ...week, ADD: "1" }],
  );
  assert.deepEqual(
    supersededPlayerWeeks([old], [{ ...old, id: "another" }], [week]),
    [],
  );
});

test("transfers retain the new team's week and all unrelated weeks", () => {
  const other = { ...week, gshlTeamId: "b", id: "new", _id: "new" };
  assert.deepEqual(
    supersededPlayerWeeks([old], [{ ...old, gshlTeamId: "b" }], [other, week]),
    [week],
  );
  for (const field of Object.keys(key))
    assert.deepEqual(
      supersededPlayerWeeks([old], [], [{ ...week, [field]: "other" }]),
      [],
    );
});

test("preserve scored, ambiguous, finalized and unmatched acquisition records", () => {
  for (const change of [
    { GP: "1" },
    { GS: 1 },
    { ADD: 1 },
    { days: "2" },
    { IRplus: "1" },
    { Rating: 1 },
    { performanceRating: 0 },
    { performanceValue: 0 },
    { _id: "different" },
  ])
    assert.deepEqual(
      supersededPlayerWeeks([old], [], [{ ...week, ...change }]),
      [],
    );
  for (const change of [
    { lineupAccountingFinalized: true },
    { lineupAccountingFinalized: undefined },
    { GP: 1 },
  ])
    assert.deepEqual(
      supersededPlayerWeeks([{ ...old, ...change }], [], [week]),
      [],
    );
  assert.deepEqual(supersededPlayerWeeks([old], [], [week, week]), []);
});
