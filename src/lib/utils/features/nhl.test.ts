import assert from "node:assert/strict";
import test from "node:test";
import {
  nhlStandingsSchema,
  nhlDateRange,
  rosterCalendar,
  remainingWeeklyGames,
  nhlGameSchema,
  nhlGameStatus,
  nhlScheduleSchema,
  toNHLSeasonId,
  isNHLSeasonId,
  getNHLHomeScheduleDays,
  countGshlPlayersByNhlTeam,
  isNHLGameFinal,
  buildNHLDivisionStandings,
  buildNHLPlayoffBracket,
  NHL_DIVISION_ORDER,
} from "./nhl";
import {
  buildScheduleNavigationHref,
  isScheduleNavigationView,
  isStandingsNavigationView,
} from "./contextual-navigation";

void test("roster calendar keeps one date header across extended matchups", () => {
  for (const [end, length] of [
    ["2027-01-03", 7],
    ["2027-01-10", 14],
    ["2027-01-17", 21],
  ] as const) {
    const { dates, header } = rosterCalendar(end, "2026-12-28", end);
    assert.equal(dates.length, length);
    assert.equal(dates[0], "2026-12-28");
    assert.equal(dates.at(-1), end);
    assert.deepEqual(
      header.map((day) => day.date),
      dates.slice(-7),
    );
    assert.deepEqual(
      header.filter((day) => day.today),
      [{ date: end, today: true, past: false }],
    );
  }
  const mid = rosterCalendar("2027-01-05", "2026-12-28", "2027-01-17");
  assert.equal(mid.header[1]?.today, true);
  assert.deepEqual(
    mid.header.filter((day) => day.past).map((day) => day.date),
    ["2027-01-04"],
  );
  const rollover = rosterCalendar("2027-01-11", "2026-12-28", "2027-01-17");
  assert.equal(rollover.header[0]?.today, true);
  assert.ok(rollover.header.every((day) => !day.past));
  assert.deepEqual(rollover.dates, mid.dates);
  assert.deepEqual(rosterCalendar("2027-01-05").dates, mid.dates.slice(7, 14));
});

void test("Home NHL divisions retain official order and points without mutating the source", () => {
  const rows = NHL_DIVISION_ORDER.flatMap((divisionName, d) =>
    Array.from({ length: 8 }, (_, i) => ({
      divisionName,
      divisionSequence: 8 - i,
      teamName: { default: `Team ${d}-${i}` },
      teamAbbrev: { default: `${d}-${i}` },
      conferenceName: "Test",
      gamesPlayed: 20,
      wins: 10,
      losses: 8,
      otLosses: 2,
      points: i === 0 ? 0 : 100 + i,
      goalDifferential: 0,
      date: "2026-11-18",
      seasonId: 20262027,
    })),
  ).reverse();
  const before = structuredClone(rows);
  const divisions = buildNHLDivisionStandings(rows);
  assert.deepEqual(
    divisions.map((d) => d.name),
    NHL_DIVISION_ORDER,
  );
  for (const division of divisions) {
    assert.deepEqual(
      division.teams.map((t) => t.divisionSequence),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
    assert.equal(division.teams[7]?.points, 0);
    assert.equal(division.teams[0]?.points, 107);
  }
  assert.deepEqual(rows, before);
  assert.deepEqual(
    buildNHLDivisionStandings([]).map((d) => d.teams.length),
    [0, 0, 0, 0],
  );
});

void test("2020-21 standings accept division-only teams and retain the season's division names", () => {
  const names = [
    "Discover Central",
    "Honda West",
    "MassMutual East",
    "Scotia North",
  ];
  const { standings } = nhlStandingsSchema.parse({
    standings: names.map((divisionName, i) => ({
      divisionName,
      divisionSequence: 1,
      teamName: { default: "Team " + i },
      teamAbbrev: { default: String(i) },
      gamesPlayed: 56,
      wins: 28,
      losses: 28,
      otLosses: 0,
      points: 56,
      goalDifferential: 0,
      date: "2021-05-19",
      seasonId: 20202021,
    })),
  });
  assert.deepEqual(
    buildNHLDivisionStandings(standings).map((d) => [d.name, d.teams.length]),
    names.map((name) => [name, 1]),
  );
});
void test("Three Stars are available only for final NHL game states", () => {
  for (const state of ["FINAL", "OFF"])
    assert.equal(isNHLGameFinal(state), true);
  for (const state of ["FUT", "PRE", "LIVE", "CRIT"])
    assert.equal(isNHLGameFinal(state), false);
});

void test("GSHL roster counts deduplicate players and NHL aliases, including all supplied roster slots", () => {
  assert.deepEqual(
    countGshlPlayersByNhlTeam([
      { id: "starter", nhlTeam: ["NJ", "NJD"] },
      { id: "starter", nhlTeam: ["NJD"] },
      { id: "bench", nhlTeam: [" njd "] },
      { id: "injured", nhlTeam: ["TOR"] },
      { id: "unknown", nhlTeam: [] },
      { id: "missing", nhlTeam: null },
    ]),
    { NJD: 2, TOR: 1 },
  );
  assert.deepEqual(countGshlPlayersByNhlTeam([]), {});
});

void test("home NHL dates follow Eastern time across the year boundary", () => {
  const days = getNHLHomeScheduleDays(new Date("2027-01-01T02:00:00Z"));
  assert.deepEqual(
    days.map(({ date, label, seasonId }) => ({ date, label, seasonId })),
    [
      { date: "2026-12-30", label: "Yesterday", seasonId: 20262027 },
      { date: "2026-12-31", label: "Today", seasonId: 20262027 },
      { date: "2027-01-01", label: "Tomorrow", seasonId: 20262027 },
    ],
  );
});

void test("matchup schedule rolls over at 3 a.m. Eastern, including DST and year boundaries", () => {
  for (const [instant, expected] of [
    ["2027-01-01T05:00:00Z", "2026-12-31"],
    ["2027-01-01T07:59:59Z", "2026-12-31"],
    ["2027-01-01T08:00:00Z", "2027-01-01"],
    ["2026-10-02T04:00:00Z", "2026-10-01"],
    ["2026-10-02T06:59:59Z", "2026-10-01"],
    ["2026-10-02T07:00:00Z", "2026-10-02"],
    ["2026-03-08T06:59:59Z", "2026-03-07"],
    ["2026-03-08T07:00:00Z", "2026-03-08"],
    ["2026-11-01T05:30:00Z", "2026-10-31"],
    ["2026-11-01T06:30:00Z", "2026-10-31"],
    ["2026-11-01T07:59:59Z", "2026-10-31"],
    ["2026-11-01T08:00:00Z", "2026-11-01"],
  ] as const) {
    assert.equal(
      getNHLHomeScheduleDays(new Date(instant), 3)[1]?.date,
      expected,
      instant,
    );
  }
});

void test("home NHL dates stay consecutive through daylight saving changes", () => {
  for (const [instant, expected] of [
    ["2026-03-08T16:00:00Z", ["2026-03-07", "2026-03-08", "2026-03-09"]],
    ["2026-11-01T17:00:00Z", ["2026-10-31", "2026-11-01", "2026-11-02"]],
  ] as const) {
    assert.deepEqual(
      getNHLHomeScheduleDays(new Date(instant)).map((day) => day.date),
      expected,
    );
  }
});

void test("home NHL requests use the season for each day at the summer rollover", () => {
  assert.deepEqual(
    getNHLHomeScheduleDays(new Date("2026-07-01T16:00:00Z")).map(
      (day) => day.seasonId,
    ),
    [20252026, 20262027, 20262027],
  );
});

void test("GSHL ending years map to NHL season IDs and invalid IDs stay rejected", () => {
  assert.equal(toNHLSeasonId("2027"), 20262027);
  assert.equal(toNHLSeasonId(2026), 20252026);
  assert.equal(toNHLSeasonId("2021"), 20202021);
  for (const year of [undefined, "", "2026-27", "invalid", 1917, 2101])
    assert.equal(toNHLSeasonId(year), undefined);
  assert.equal(isNHLSeasonId(20262027), true);
  assert.equal(isNHLSeasonId(20262028), false);
  assert.equal(isNHLSeasonId(20262027.5), false);
});

const game = nhlGameSchema.parse({
  id: 1,
  season: 20252026,
  gameType: 2,
  startTimeUTC: "2026-01-06T00:00:00Z",
  gameState: "FUT",
  gameScheduleState: "OK",
  awayTeam: { abbrev: "TOR", placeName: { default: "Toronto" } },
  homeTeam: { abbrev: "MTL", placeName: { default: "Montréal" } },
});

void test("remaining games include later today through Sunday and exclude games already underway", () => {
  const schedule = {
    gameWeek: [
      {
        date: "2026-01-05",
        games: [
          game,
          { ...game, gameState: "LIVE" },
          { ...game, gameState: "FINAL" },
          { ...game, gameScheduleState: "PPD" },
          { ...game, gameScheduleState: "CNCL" },
        ],
      },
      {
        date: "2026-01-11",
        games: [{ ...game, startTimeUTC: "2026-01-12T01:00:00Z" }],
      },
      {
        date: "2026-01-12",
        games: [{ ...game, startTimeUTC: "2026-01-13T01:00:00Z" }],
      },
    ],
  };
  assert.deepEqual(
    remainingWeeklyGames(
      schedule,
      "2026-01-05",
      Date.parse("2026-01-05T23:59:00Z"),
    ),
    { TOR: 2, MTL: 2 },
  );
  assert.deepEqual(
    remainingWeeklyGames(schedule, "2026-01-05", Date.parse(game.startTimeUTC)),
    { TOR: 1, MTL: 1 },
  );
  assert.deepEqual(
    remainingWeeklyGames(
      schedule,
      "2026-01-11",
      Date.parse("2026-01-12T02:00:00Z"),
    ),
    {},
  );
});

void test("NHL date ranges include both endpoints and preserve dates over DST and year boundaries", () => {
  assert.deepEqual(nhlDateRange("2026-12-30", "2027-01-02"), [
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
  assert.equal(nhlDateRange("2026-03-02", "2026-03-15").length, 14);
  for (const [start, end] of [
    ["2026-02-30", "2026-03-01"],
    ["2026-01-02", "2026-01-01"],
    ["2026-01-01", "2026-03-01"],
    ["bad", "bad"],
  ]) {
    assert.throws(() => nhlDateRange(start!, end!));
  }
});

void test("NHL game labels distinguish scheduled, postponed, live and final games", () => {
  assert.equal(nhlGameStatus(game), "7:00 PM EST");
  assert.equal(
    nhlGameStatus({ ...game, gameScheduleState: "TBD" }),
    "Time TBD",
  );
  assert.equal(
    nhlGameStatus({ ...game, gameScheduleState: "PPD" }),
    "Postponed",
  );
  assert.equal(
    nhlGameStatus({
      ...game,
      gameState: "LIVE",
      periodDescriptor: { number: 2, periodType: "REG" },
    }),
    "Live · P2",
  );
  assert.equal(
    nhlGameStatus({
      ...game,
      gameState: "OFF",
      gameOutcome: { lastPeriodType: "SO" },
    }),
    "Final / SO",
  );
  assert.equal(nhlGameStatus({ ...game, gameState: "FINAL" }), "Final");
});

void test("schedule schema accepts unplayed games without scores and days without games", () => {
  assert.equal(
    nhlScheduleSchema.parse({
      gameWeek: [
        { date: "2026-01-05", games: [game] },
        { date: "2026-01-06", games: [] },
      ],
    }).gameWeek.length,
    2,
  );
  assert.equal(
    nhlScheduleSchema.safeParse({ error: "upstream failure" }).success,
    false,
  );
});

void test("NHL views support deep links and preserve the picked week without a stale team selection", () => {
  assert.ok(isScheduleNavigationView("nhl"));
  assert.ok(isStandingsNavigationView("nhl"));
  assert.equal(
    buildScheduleNavigationHref("?owner=old&view=week&week=old", {
      view: "nhl",
      season: "season-1",
      week: "week-5",
    }),
    "/schedule?view=nhl&season=season-1&week=week-5",
  );
});

void test("each conference leader draws WC2 even when both wild cards come from one division", () => {
  const rows = NHL_DIVISION_ORDER.flatMap((divisionName, d) =>
    Array.from({ length: d % 2 === 0 ? 5 : 3 }, (_, i) => ({
      divisionName,
      divisionSequence: i + 1,
      conferenceSequence: d % 2 === 1 ? i + 1 : i + 4,
      wildcardSequence: i > 2 ? i - 2 : 0,
      conferenceName: d < 2 ? "Eastern" : "Western",
      teamAbbrev: { default: divisionName + i },
      teamName: { default: divisionName + i },
      gamesPlayed: 20,
      wins: 10,
      losses: 10,
      otLosses: 0,
      points: 20,
      goalDifferential: 0,
      date: "2026-11-30",
      seasonId: 20262027,
    })),
  );
  for (const side of buildNHLPlayoffBracket(rows.reverse())) {
    assert.equal(side.groups.length, 2);
    for (const { matchups } of side.groups) {
      const [[leader, wildcard], [second, third]] = matchups;
      assert.equal(
        wildcard.wildcardSequence,
        leader.conferenceSequence === 1 ? 2 : 1,
      );
      assert.deepEqual(
        [second.divisionSequence, third.divisionSequence],
        [2, 3],
      );
      assert.equal(second.divisionName, third.divisionName);
    }
  }
});
