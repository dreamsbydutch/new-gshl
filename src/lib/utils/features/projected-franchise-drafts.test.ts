import assert from "node:assert/strict";
import test from "node:test";
import type { Contract, Matchup } from "@gshl-types";
import {
  projectedFranchiseOrder,
  franchiseDraftInventory,
} from "./projected-franchise-drafts";

const clubs = Array.from({ length: 14 }, (_, i) => ({
  id: "f" + (i + 1),
  ownerId: "o" + (i + 1),
}));
const teams = clubs.map((club, i) => ({
  id: "t" + (i + 1),
  franchiseId: club.id,
}));
const standings = teams.map((team, i) => ({
  gshlTeamId: team.id,
  overallRk: i + 1,
}));
const order = projectedFranchiseOrder(clubs, teams, standings, [], []);
void test("projects stable franchise/round assets, respects delays in the snake, contracts and issued transfers", () => {
  const date = "2027-10-01";
  const issued = {
    id: "trade",
    round: "1",
    pick: "1",
    gshlTeamId: "t1",
    originalTeamId: "t14",
    playerId: null,
    isSigning: false,
  };
  const contract = {
    playerId: "p",
    ownerId: "o14",
    startDate: "2026-10-01",
    expiryDate: "2028-04-01",
    contractType: ["STANDARD"],
  } as Contract;
  const picks = franchiseDraftInventory(
    date,
    order,
    teams,
    [issued],
    [contract],
  );
  const last = {
    ...issued,
    round: "15",
    pick: "199",
    gshlTeamId: "t14",
    originalTeamId: "t14",
  };
  const mixed = franchiseDraftInventory(date, order, teams, [last], [contract]);
  assert.equal(mixed.find((p) => p.playerId === "p")?.pick, "199");
  assert.equal(last.playerId, null);
  assert.equal(picks.length, 210);
  assert.equal(picks[0]?.id, "trade");
  assert.equal(picks[14]?.projectedFranchiseId, "f14");
  assert.equal(picks[28]?.projectedFranchiseId, "f1");
  assert.equal(
    picks.filter((p) => p.projectedFranchiseId === "f14" && !p.isSigning)
      .length,
    13,
  );
  assert.equal(picks.find((p) => p.playerId === "p")?.round, "15");
  const changed = franchiseDraftInventory(
    date,
    [...order].reverse(),
    teams,
    [],
    [],
  );
  assert.equal(changed[27]?.id, picks[14]?.id);
});

void test("completed tournament games replace reverse standings across all 14 placements", () => {
  const game = (
    w: number,
    type: Matchup["gameType"],
    home: number,
    away: number,
    homeScore = 6,
    awayScore = 4,
  ) => ({
    weekId: String(w),
    gameType: type,
    homeTeamId: "t" + home,
    awayTeamId: "t" + away,
    isComplete: true,
    homeWin: homeScore > awayScore,
    awayWin: awayScore > homeScore,
    homeScore,
    awayScore,
  });
  const games = [
    game(1, "LT", 9, 10),
    game(1, "LT", 11, 12),
    game(1, "LT", 13, 14),
    game(1, "QF", 1, 8),
    game(1, "QF", 2, 7),
    game(1, "QF", 3, 6),
    game(1, "QF", 4, 5),
    game(2, "LT", 13, 11),
    game(2, "LT", 9, 14),
    game(2, "LT", 10, 12, 8, 2),
    game(2, "LT", 8, 7),
    game(2, "LT", 6, 5),
    game(2, "SF", 1, 4),
    game(2, "SF", 2, 3),
    game(3, "LT", 9, 13),
    game(3, "LT", 11, 14),
    game(3, "LT", 12, 10, 6, 4),
    game(3, "LT", 6, 8),
    game(3, "LT", 5, 7),
    game(3, "LT", 3, 4),
    game(3, "F", 1, 2),
  ];
  const draft = projectedFranchiseOrder(
    clubs,
    teams,
    standings,
    ["1", "2", "3"],
    games,
  );
  assert.deepEqual(
    draft.map((f) => f.id),
    [9, 13, 11, 14, 10, 12, 6, 8, 5, 7, 3, 4, 2, 1].map((i) => "f" + i),
  );
  assert.equal(order[0]?.id, "f14");
});
