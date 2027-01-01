import assert from "node:assert/strict";
import test from "node:test";
import { parseLiveStatGames, planLiveStats } from "./live-stat-plan";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-31T22:00:00Z");
const game = (date: string, state: string, startsIn = 0, schedule = "OK") => ({
  date,
  state,
  scheduleState: schedule,
  startsAt: now + startsIn * HOUR,
});
const plan = (games: ReturnType<typeof game>[], matchedThrough?: string) =>
  planLiveStats({ now, games, matchedThrough, liveMinutes: 15 });

void test("live games are checked at the live interval", () => {
  const result = plan([
    game("2026-12-30", "LIVE"),
    game("2026-12-31", "FUT", 3),
  ]);
  assert.deepEqual(result.live, ["2026-12-30"]);
  assert.equal(result.nextAt, now + HOUR / 4);
});

void test("nothing runs before the next game starts", () => {
  const result = plan([game("2026-12-31", "FUT", 2)], "2026-12-30");
  assert.deepEqual([result.live, result.finished], [[], []]);
  assert.equal(result.nextAt, now + 2 * HOUR + HOUR / 12);
});

void test("a finished date is checked hourly until it is confirmed", () => {
  const games = [game("2026-12-30", "OFF"), game("2026-12-30", "FINAL")];
  assert.deepEqual(plan(games).finished, ["2026-12-30"]);
  assert.equal(plan(games).nextAt, now + HOUR);
  const confirmed = plan(games, "2026-12-30");
  assert.deepEqual(confirmed.finished, []);
  assert.equal(confirmed.nextAt, now + 6 * HOUR);
});

void test("a partly finished date waits for its remaining games", () => {
  const result = plan([
    game("2026-12-31", "FINAL"),
    game("2026-12-31", "PRE", 1),
  ]);
  assert.deepEqual(result.finished, []);
  assert.equal(result.nextAt, now + HOUR + HOUR / 12);
});

void test("delayed starts are not polled faster than live games", () => {
  assert.equal(plan([game("2026-12-31", "PRE", -2)]).nextAt, now + HOUR / 4);
});

void test("postponed games never hold up a date", () => {
  const result = plan([
    game("2026-12-31", "FINAL"),
    game("2026-12-31", "FUT", 1, "PPD"),
  ]);
  assert.deepEqual(result.finished, ["2026-12-31"]);
});

void test("the schedule feed must cover the date", () => {
  const feed = (games: unknown) => ({
    gameWeek: [{ date: "2026-12-31", games }],
  });
  const row = {
    gameType: 2,
    gameState: "FUT",
    gameScheduleState: "OK",
    startTimeUTC: "2026-12-31T23:00:00Z",
  };
  assert.equal(
    parseLiveStatGames(feed([row, { ...row, gameType: 1 }]), "2026-12-31")
      .length,
    1,
  );
  assert.throws(() => parseLiveStatGames(feed([]), "2027-01-01"), /cover/);
  assert.throws(
    () => parseLiveStatGames(feed([{ gameType: 2 }]), "2026-12-31"),
    /unknown game/,
  );
});
