import assert from "node:assert/strict";
import test from "node:test";
import {
  validateNhlRatingInput,
  type NhlRatingInput,
  type NhlRatingPlayer,
} from "../../runtime/nhl-season-rating";

function skater(
  id: number,
  change: Partial<NhlRatingPlayer> = {},
): NhlRatingPlayer {
  return {
    playerId: id,
    name: `Player ${id}`,
    team: "TOR",
    position: "F",
    games: 70,
    minutes: 1200,
    fiveMinutes: 1000,
    fiveGoals: 15,
    fivePrimaryAssists: 15,
    fiveSecondaryAssists: 10,
    relativeShotShare: 0,
    netMinorPenaltiesPer60: 0,
    evMinutes: 1000,
    evGoalsAgainst: 40,
    ppMinutes: 100,
    ppGoals: 4,
    ppPrimaryAssists: 4,
    ppSecondaryAssists: 2,
    pkMinutes: 100,
    pkGoalsAgainstPer60: 7,
    highDangerShots: 50,
    ...change,
  };
}
function fixture(): NhlRatingInput {
  return {
    season: 20242025,
    gameType: 2,
    profile: "core",
    players: Array.from({ length: 8 }, (_, i) => skater(i + 1)),
  };
}

test("invalid identities, seasons, fractions and save counts fail explicitly", () => {
  const input = fixture();
  assert.throws(() => validateNhlRatingInput({ ...input, season: 20242026 }));
  assert.throws(() =>
    validateNhlRatingInput({
      ...input,
      players: [input.players[0]!, input.players[0]!],
    }),
  );
  input.players[0]!.relativeShotShare = 50;
  assert.throws(() => validateNhlRatingInput(input));
  input.players[0]!.relativeShotShare = 0;
  input.players[0]!.saves = 20;
  input.players[0]!.shotsAgainst = 10;
  assert.throws(() => validateNhlRatingInput(input));
});
