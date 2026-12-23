import assert from "node:assert/strict";
import test from "node:test";
import { draftStandings, matchesDraftPick } from "./draft-comparison";

void test("search distinguishes overall pick numbers from rounds and player names", () => {
  const pick = { name: "Jack Hughes", round: "2", pick: 21 };
  for (const term of ["#21", "21", "R2", "round 2", " HUGH "])
    assert.ok(matchesDraftPick(pick, term));
  for (const term of ["2", "#1", "R21", "smith"])
    assert.equal(matchesDraftPick(pick, term), false);
});

void test("weights finished drafts equally across league sizes, follows owners and shares ties", () => {
  const teams = ["a", "b", "c", "a2"].map((id) => ({
    id,
    ownerId: id[0]!,
    ownerFirstName: id[0]!,
    ownerLastName: null,
    name: null,
  }));
  const rows = draftStandings(
    [
      {
        complete: true,
        standings: [
          { teamId: "a", rank: 1 },
          { teamId: "b", rank: 2 },
          { teamId: "c", rank: 2 },
        ],
      },
      {
        complete: true,
        standings: [
          { teamId: "a2", rank: 2 },
          { teamId: "b", rank: 1 },
        ],
      },
      {
        complete: false,
        standings: [
          { teamId: "a2", rank: 1 },
          { teamId: "b", rank: 2 },
        ],
      },
      { complete: true, standings: [{ teamId: "c", rank: 1 }] },
      { complete: true },
    ],
    teams,
  );
  assert.deepEqual(
    rows.map(({ id, score, drafts }) => [id, score, drafts]),
    [
      ["b", 62.5, 2],
      ["a", 50, 2],
      ["c", 25, 1],
    ],
  );
  assert.deepEqual(
    draftStandings(
      [
        {
          complete: true,
          standings: teams
            .slice(0, 3)
            .map(({ id }) => ({ teamId: id, rank: 1 })),
        },
      ],
      teams,
    ).map((row) => row.rank),
    [1, 1, 1],
  );
});
