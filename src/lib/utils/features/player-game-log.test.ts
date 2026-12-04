import assert from "node:assert/strict";
import test from "node:test";
import { combinePlayerGameLogs } from "./player-game-log";
const game = (gameId: number, gameDate: string) => ({
  gameId,
  gameDate,
  teamAbbrev: "FLA",
  opponentAbbrev: "TOR",
  homeRoadFlag: "H",
  goals: 0,
});
void test("current-season game log combines phases, deduplicates and sorts newest first", () => {
  const regular = {
    seasonId: 20252026,
    gameLog: [game(1, "2025-10-01"), game(2, "2026-04-01")],
  };
  const playoffs = {
    seasonId: 20252026,
    gameLog: [game(3, "2026-05-01"), game(2, "2026-04-01")],
  };
  assert.deepEqual(
    combinePlayerGameLogs(regular, playoffs).gameLog.map((row) => row.gameId),
    [3, 2, 1],
  );
  assert.equal(regular.gameLog[0]?.gameId, 1);
  assert.equal(
    combinePlayerGameLogs(regular, { seasonId: 20252026 }).gameLog.length,
    2,
  );
  assert.throws(() => combinePlayerGameLogs(regular, { seasonId: 20242025 }));
});
