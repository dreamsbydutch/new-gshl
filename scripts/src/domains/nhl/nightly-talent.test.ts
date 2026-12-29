import assert from "node:assert/strict";
import { test } from "node:test";
import { assertTeamGames } from "./nightly-talent";
import { countObservedSkaterOnGoalAttempts } from "./official-on-goal-coverage";

void test("all clubs must agree before updating keepers", () => {
  const counts = new Map(
    Array.from({ length: 32 }, (_, i) => [String(i), 39] as const),
  );
  const games = Object.fromEntries(counts);
  assertTeamGames(counts, games);
  assert.throws(() => assertTeamGames(counts, { ...games, "1": 38 }));
  counts.delete("1");
  assert.throws(() => assertTeamGames(counts, Object.fromEntries(counts)));
});

void test("credited non-shot goal exception is specific to game and event", () => {
  const game = {
    id: 2026020015,
    rosterSpots: [{ playerId: 1, positionCode: "C" }],
    plays: [312, 313].map((eventId) => ({
      eventId,
      typeDescKey: "goal",
      details: { scoringPlayerId: 1 },
    })),
  };
  assert.equal(countObservedSkaterOnGoalAttempts(game), 1);
  assert.equal(
    countObservedSkaterOnGoalAttempts({ ...game, id: 2026020016 }),
    2,
  );
});
