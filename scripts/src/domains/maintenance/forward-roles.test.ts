import assert from "node:assert/strict";
import test from "node:test";
import {
  assessRoles,
  forwardGames,
  forwardRoleSeason,
  type RoleGame,
} from "./forward-roles";
import { reconcilePlayerPositions } from "./player-position";

test("automatic role seasons roll over in October and span New Year", () => {
  assert.equal(forwardRoleSeason(new Date("2026-09-30")), 20252026);
  assert.equal(forwardRoleSeason(new Date("2026-10-01")), 20262027);
  assert.equal(forwardRoleSeason(new Date("2027-01-01")), 20262027);
});

function sample(
  left: number,
  center: number,
  right: number,
  drawGames = center,
): RoleGame[] {
  return Array.from({ length: left + center + right }, (_, id) => ({
    id,
    date: "2026-01-01",
    role: id < center ? "C" : id < center + left ? "LW" : "RW",
    draws: id < drawGames ? 4 : 0,
  }));
}
test("a second position needs five games and 15 percent", () => {
  assert.deepEqual(assessRoles(sample(16, 0, 4)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(15, 0, 5)).positions, ["LW", "RW"]);
  assert.deepEqual(assessRoles(sample(14, 6, 0)).positions, ["C", "LW"]);
  assert.deepEqual(assessRoles(sample(14, 6, 0, 0)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(52, 0, 8)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(51, 0, 9)).positions, ["LW", "RW"]);
  assert.deepEqual(assessRoles(sample(28, 12, 0, 6)).positions, ["C", "LW"]);
  assert.deepEqual(assessRoles(sample(28, 12, 0, 5)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(0, 40, 0, 0)).positions, []);
  assert.deepEqual(assessRoles(sample(10, 10, 0)).positions, ["C", "LW"]);
});
test("regular draws earn center independently of the projected wing", () => {
  const winger = assessRoles(sample(0, 4, 38, 40));
  assert.equal(winger.allDrawGames, 40);
  assert.equal(winger.centerDrawGames, 4);
  assert.deepEqual(winger.positions, ["C", "RW"]);
  assert.deepEqual(assessRoles(sample(40, 0, 0, 20)).positions, ["C", "LW"]);
  assert.deepEqual(assessRoles(sample(40, 0, 0, 19)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(20, 0, 0, 11)).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(20, 0, 0, 12)).positions, ["C", "LW"]);
  assert.deepEqual(assessRoles(sample(19, 0, 0, 19)).positions, []);
  const steady = (draws: number) =>
    assessRoles(sample(40, 0, 0).map((g) => ({ ...g, draws }))).positions;
  assert.deepEqual(steady(3), ["C", "LW"]);
  assert.deepEqual(steady(2), ["LW"]);
});
test("only unique recent games count, including unmatched appearances in coverage", () => {
  const rows = sample(60, 20, 0);
  assert.deepEqual(assessRoles([...rows, ...rows]).positions, ["LW"]);
  assert.deepEqual(assessRoles(sample(19, 0, 0)).positions, []);
  assert.deepEqual(
    assessRoles(rows.map((g) => (g.id >= 60 ? { ...g, role: undefined } : g)))
      .positions,
    [],
  );
});
test("projects both wings by line order and counts wins and losses only at five on five", () => {
  const rosterSpots = ["A", "B", "C", "D", "D"].map((name, i) => ({
    playerId: i + 1,
    firstName: { default: name },
    lastName: { default: "Test" },
    positionCode: "C",
  }));
  const rows = forwardGames(
    {
      id: 1,
      gameDate: "2026-01-01",
      gameState: "OFF",
      rosterSpots,
      plays: ["1551", "1541"].map((situationCode) => ({
        typeDescKey: "faceoff",
        situationCode,
        details: { winningPlayerId: 1, losingPlayerId: 2 },
      })),
    },
    "**Team projected lineup**\n\nA Test -- B Test -- C Test\nD Test -- Scratch -- Other\n\nScratched -- Extra -- Other",
  );
  assert.deepEqual(
    rows.map((r) => r.game.role),
    ["LW", "C", "RW", undefined, undefined],
  );
  assert.deepEqual(
    rows.map((r) => r.game.draws),
    [1, 1, 0, 0, 0],
  );
});
test("bio sync overrides stale eligibility, holds ambiguous IDs, and is idempotent", () => {
  const player = {
    id: "one",
    nhlApiId: "7",
    nhlPos: ["C", "LW"],
    posGroup: "F",
  };
  const input = {
    forwardRoles: new Map([["7", assessRoles(sample(36, 4, 0))]]),
    playerDays: [{ playerId: "one", nhlPos: ["C", "RW"] }],
    yahooPlayers: [],
  };
  const result = reconcilePlayerPositions({ ...input, players: [player] });
  assert.deepEqual(result.updates, [
    { id: "one", data: { nhlPos: ["LW"], posGroup: "F" } },
  ]);
  assert.equal(
    reconcilePlayerPositions({
      ...input,
      players: [{ ...player, nhlPos: ["LW"] }],
    }).updates.length,
    0,
  );
  assert.equal(
    reconcilePlayerPositions({
      ...input,
      players: [player, { ...player, id: "two" }],
    }).updates.length,
    0,
  );
  assert.equal(
    reconcilePlayerPositions({
      ...input,
      players: [player],
      forwardRoles: new Map(),
    }).updates.length,
    0,
  );
});
