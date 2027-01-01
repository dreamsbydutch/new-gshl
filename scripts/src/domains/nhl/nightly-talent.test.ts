import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nativeStatsBehind,
  reusableGameReport,
  assertTeamGames,
} from "./nightly-talent";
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

void test("stale first-night reports never age into verified game data", () => {
  const day = "2026-12-28";
  assert.equal(
    reusableGameReport(day, "2026-12-29T16:51:45Z", "2027-01-15"),
    false,
  );
  assert.equal(
    reusableGameReport(day, "2026-12-31T11:00:00Z", "2026-12-31"),
    true,
  );
  assert.equal(
    reusableGameReport(undefined, "2026-12-31T11:00:00Z", "2026-12-31"),
    false,
  );
  assert.equal(reusableGameReport(day, "invalid", "2026-12-31"), false);
});

void test("only complete lagging club totals trigger one native refresh", () => {
  const final = new Map(
    Array.from({ length: 32 }, (_, i) => [String(i), 40] as const),
  );
  const stored = Object.fromEntries(final);
  assert.equal(nativeStatsBehind(final, stored), false);
  assert.equal(nativeStatsBehind(final, { ...stored, "1": 39 }), true);
  assert.equal(
    nativeStatsBehind(final, { ...stored, "1": 39, "2": 41 }),
    false,
  );
  assert.equal(
    nativeStatsBehind(final, { ...stored, "1": 39, "2": NaN }),
    false,
  );
  assert.equal(nativeStatsBehind(final, {}), false);
});
