import assert from "node:assert/strict";
import test from "node:test";
import { juniorFinals, newFinals } from "./lib/worldJuniors";
import {
  juniorStarts,
  nextJuniorCheck,
  intervalMs,
} from "../src/lib/utils/features/world-junior-schedule";

const event = {
  status: "final",
  league: { slug: "wjhc" },
  game_date: "2026-12-29T20:30:00Z",
  home_team: { abbreviation: "FIN", api_uri: "fin" },
  away_team: { abbreviation: "USA", api_uri: "usa" },
  box_score: {
    under_review: false,
    progress: { status: "final", overtime: true, shootout: false },
    score: { home: { score: 1 }, away: { score: 2 }, winning_team: "usa" },
  },
};
void test("World Juniors accept only confirmed finals in this tournament", () => {
  const b = event.box_score;
  assert.deepEqual(
    juniorFinals([
      { ...event, status: "pre_game" },
      { ...event, status: "in_progress" },
      { ...event, game_date: "2025-12-29T20:30:00Z" },
      { ...event, box_score: { ...b, under_review: true } },
      {
        ...event,
        box_score: { ...b, score: { ...b.score, winning_team: "fin" } },
      },
    ]),
    [],
  );
  const rows = juniorFinals([event, event]);
  const added = newFinals([], rows);
  assert.equal(added.length, 1);
  const game = added[0]!;
  assert.equal(game.sourceRow, 1480);
  assert.equal(game.ot, "OT");
  assert.deepEqual([game.teamA.points, game.teamB.points], [1, 2]);
  assert.deepEqual(newFinals(added, rows), []);
  assert.throws(() => newFinals(added, [{ ...game, ot: null }]), /Conflicting/);
});
void test("a stale review flag requires corroborating final statuses and clock", () => {
  const reviewed = {
    ...event,
    event_status: "final",
    box_score: {
      ...event.box_score,
      under_review: true,
      progress: {
        ...event.box_score.progress,
        event_status: "final",
        clock_label: "Final (OT)",
      },
    },
  };
  assert.equal(juniorFinals([reviewed]).length, 1);
  assert.equal(
    juniorFinals([{ ...reviewed, event_status: "in_progress" }]).length,
    0,
  );
});
void test("knockout games use the medal round and shootout indicator", () => {
  const game = juniorFinals([
    {
      ...event,
      game_description: "WJHC | Gold Medal Game",
      game_date: "2027-01-06T01:30:00Z",
      box_score: {
        ...event.box_score,
        progress: { ...event.box_score.progress, shootout: true },
      },
    },
  ])[0]!;
  assert.equal(game.phase, "gold");
  assert.equal(game.ot, "SO");
  assert.equal(game.sourceRow, 1497);
});
void test("no polling in gaps or after gold, one five-minute tick for concurrent games", () => {
  const first = juniorStarts[0]!,
    second = juniorStarts[1]!,
    last = juniorStarts.at(-1)!;
  assert.equal(nextJuniorCheck(first.start - 10000, []), first.start);
  assert.equal(
    nextJuniorCheck(first.start, [], true),
    first.start + intervalMs,
  );
  assert.equal(
    nextJuniorCheck(first.start + 7200000, [first.row], true),
    second.start,
  );
  assert.equal(
    nextJuniorCheck(second.start, [], true),
    second.start + intervalMs,
  );
  assert.equal(nextJuniorCheck(last.start, [last.row], true), null);
  assert.equal(nextJuniorCheck(last.start + 14400000, []), null);
  assert.equal(
    nextJuniorCheck(Date.UTC(2027, 0, 1, 12), []),
    Date.UTC(2027, 0, 2, 16),
  );
});
