import assert from "node:assert/strict";
import test from "node:test";

import goalieUsageJson from "../../data/nhl-goalie-usage.json";
import usageJson from "../../data/nhl-lineup-usage.json";
import finishedSeasons from "../../data/nhl-season-ratings.json";
import type { HockeyRate } from "../../types/hockey-value";
import type { HockeyRatingRow } from "../../types/hockey-ratings";
import type { NhlOrganizationPlayer } from "../../types/nhl-organizations";
import { parseSeasonRatings } from "./hockey-ratings";
import {
  buildHockeyLineups,
  buildHockeySeasonTeams,
  contractHockeyRatings,
  formatGoalsValue,
  NO_GAMES_SEASON_RATING,
} from "./hockey-value";
import { parseNhlGoalieUsageArtifact } from "./nhl-goalie-usage";
import { parseNhlLineupUsageArtifact } from "./nhl-lineup-usage";

const usage = parseNhlLineupUsageArtifact(usageJson);
const goalieUsage = parseNhlGoalieUsageArtifact(goalieUsageJson);
const roster: NhlOrganizationPlayer[] = (["F", "D", "G"] as const).flatMap(
  (position, group) =>
    Array.from({ length: [14, 8, 2][group]! }, (_, i) => ({
      nhlPlayerId: (group + 1) * 100 + i,
      playerName: `${position}${i}`,
      position,
      membership: "nhl-roster" as const,
    })),
);
const organizations = (players = roster) => ({
  seasonId: 20262027,
  updatedAt: 0,
  teams: [{ abbr: "TOR", name: "Toronto", roster: players }],
});
const rates = (goalsPer60: number) =>
  new Map<number, HockeyRate>(
    roster.map((p) => [p.nhlPlayerId, { position: p.position, goalsPer60 }]),
  );
const lineup = (
  found = rates(0.5),
  mode: "projected" | "standard" = "standard",
  year = 2027,
) =>
  buildHockeyLineups(
    organizations(),
    found,
    usage,
    goalieUsage,
    year,
    mode,
  )[0]!;

void test("a team adds up its players' rates over one ice-time budget", () => {
  const team = lineup();
  // 360 player-minutes a game at half a goal an hour, over 82 games.
  assert.ok(Math.abs(team.gar! - (0.5 * 360 * 82) / 60) < 1e-9);
  assert.equal(team.rank, 1);
});

void test("an unrated player leaves the team without a total", () => {
  const found = rates(0.5);
  found.delete(100);
  const team = lineup(found);
  assert.equal(team.gar, null);
  assert.deepEqual(
    team.unmodeled.map((p) => p.playerName),
    ["F0"],
  );
  // A goalie's rate never describes a skater.
  found.set(100, { position: "G", goalsPer60: 0.5 });
  assert.equal(lineup(found).gar, null);
});

void test("rosters and ice time must match the rated season", () => {
  assert.throws(() => lineup(rates(1), "standard", 2028));
  assert.throws(() =>
    buildHockeyLineups(
      organizations(),
      rates(1),
      { ...usage, cutoffYear: 2025 },
      goalieUsage,
      2027,
    ),
  );
});

void test("past teams count one-club players and only list the rest", () => {
  const seasons = parseSeasonRatings({
    version: "hockey-season-ratings-v1",
    names: { 1: "Ann Able", 2: "Bo Baker" },
    seasons: {
      2026: [
        [1, "F", "TOR", 90, 82, 20, 20],
        [2, "D", "TOR/MIN", 60, 82, 20, 9],
      ],
    },
  });
  const teams = buildHockeySeasonTeams(
    [{ id: "t1", name: "Toronto", abbr: "TOR" }],
    seasons,
    2025,
  );
  const toronto = teams.find((t) => t.id === "t1")!;
  assert.equal(toronto.knownSubtotal, 20);
  assert.deepEqual(
    toronto.unallocated.map((p) => p.playerName),
    ["Bo Baker"],
  );
  assert.equal(teams.find((t) => t.abbr === "MIN")!.knownSubtotal, 0);
  assert.deepEqual(buildHockeySeasonTeams([], seasons, 2014), []);
});

void test("every finished season has 30 to 32 clubs with goals values", () => {
  const seasons = parseSeasonRatings(finishedSeasons);
  for (const [year, rows] of seasons) {
    const count = buildHockeySeasonTeams([], seasons, year - 1).length;
    assert.equal(count, year < 2018 ? 30 : year < 2022 ? 31 : 32);
    assert.ok(rows.every((r) => Number.isFinite(r.goals)));
  }
});

const person = {
  nhlPlayerId: 1,
  talent: { rating: 80, rank: 1, positionRank: 1 },
  season: { rating: 70, rank: 1, positionRank: 1 },
} as HockeyRatingRow;
const current = { seasonStartYear: 2026, byId: new Map([[1, person]]) };
const finished = new Map([
  [2025, new Map([[2, 50]])],
  [2026, new Map([[1, 60]])],
]);
const contract = (start: number, expiry: number, nhlPlayerId = 1) =>
  contractHockeyRatings(
    {
      nhlPlayerId,
      startSeasonStartYear: start,
      expirySeasonStartYear: expiry,
    },
    finished,
    current,
  );

void test("a contract averages completed seasons and shows talent while signed", () => {
  const signed = contract(2024, 2027);
  assert.deepEqual(
    signed.seasons.map((s) => s.state),
    ["no-games", "rated", "in-progress", "future"],
  );
  assert.equal(signed.average, (NO_GAMES_SEASON_RATING + 60) / 2);
  assert.equal(signed.talent, 80);
  assert.equal(contract(2025, 2025).talent, null);
  assert.equal(contract(2026, 2027).average, null);
});

void test("a contract with seasons before the ratings has no average", () => {
  const old = contract(2023, 2025);
  assert.deepEqual([old.average, old.covered, old.completed], [null, 2, 3]);
  assert.equal(contract(2025, 2026, 0).average, null);
});

void test("goals value shows its sign and never a negative zero", () => {
  assert.equal(formatGoalsValue(12.34), "+12.3");
  assert.equal(formatGoalsValue(-0.04), "0.0");
  assert.equal(formatGoalsValue(null), "—");
});
