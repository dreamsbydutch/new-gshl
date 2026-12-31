import assert from "node:assert/strict";
import { test } from "node:test";
import {
  needsHockeyRefresh,
  nativeStatsBehind,
  reusableGameReport,
  publicTalent,
  assertTeamGames,
} from "./nightly-talent";
import { countObservedSkaterOnGoalAttempts } from "./official-on-goal-coverage";

void test("final game reports get a single correction check", () => {
  const through = "2026-12-28";
  const previous = { through, sourceFetchedAt: Date.parse("2026-12-29") };
  assert.equal(needsHockeyRefresh(through, previous, "2026-12-29"), false);
  assert.equal(needsHockeyRefresh(through, previous, "2026-12-30"), true);
  assert.equal(
    needsHockeyRefresh(
      through,
      { ...previous, sourceFetchedAt: Date.parse("2026-12-30") },
      "2026-12-31",
    ),
    false,
  );
  assert.equal(needsHockeyRefresh("2026-12-29", previous, "2026-12-30"), true);
});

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

void test("only ranked goalies contribute saving per official hour", () => {
  const plan = {
    metadata: {
      nhlSeason: 20262027,
      modelVersion: "nhl-hockey-overall-reviewed-v1",
      gameType: 2,
      sourceHash: "a".repeat(64),
      sourceFetchedAt: Date.parse("2026-12-29"),
    },
    season: { status: "ready" },
    results: [1, 2, 3, 4].map((id) => ({
      nhlPlayerId: id,
      name: "Player " + id,
      team: "ANA",
      position: id === 3 ? "D" : "G",
      games: 10,
      minutes: id * 120,
      status: "rated",
      seasonValue: 10,
      hockeyOverall: {
        qualification: id === 4 ? "provisional" : "ranked",
        sourceStatus: "rated",
        coverage: { officialMinutes: 0.5 },
        components: { saving: 1 },
      },
    })),
  };
  const exportData = () =>
    publicTalent(
      plan as unknown as Parameters<typeof publicTalent>[0],
      "2026-12-28",
    );
  assert.deepEqual(exportData().unrankedIds, [4]);
  assert.equal(exportData().goalieSavingPer60, 2 / 3);
  plan.results[0].hockeyOverall.components.saving = NaN;
  assert.throws(exportData, /saving/);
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
