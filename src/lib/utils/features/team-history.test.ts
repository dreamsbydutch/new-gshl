import assert from "node:assert/strict";
import test from "node:test";

import type {
  TeamHistoryMatchupSummary,
  TeamHistoryTeamSummary,
} from "@gshl-types";
import {
  filterOwnerMatchups,
  emptyHistoryFilters,
  seasonMilestones,
  seasonHasStarted,
  postseason,
  indexPlayoffs,
  historyResult,
  buildHistorySchedule,
} from "./team-history";

const emptyPlayoffs = indexPlayoffs({ matchups: [], teams: [] });

void test("builds opponent options from historical owner teams", () => {
  const matchup: TeamHistoryMatchupSummary = {
    id: "matchup-1",
    seasonId: "season-old",
    weekId: "week-1",
    homeTeamId: "historical-owner-team",
    awayTeamId: "historical-opponent-team",
    gameType: "CC",
  };
  const teams: TeamHistoryTeamSummary[] = [
    {
      id: "historical-owner-team",
      name: "Owner Team",
      logoUrl: null,
      confAbbr: "SV",
      ownerId: "owner-1",
      ownerFirstName: "Current",
      ownerLastName: "Owner",
    },
    {
      id: "historical-opponent-team",
      name: "Opponent Team",
      logoUrl: null,
      confAbbr: "HH",
      ownerId: "owner-2",
      ownerFirstName: "Rival",
      ownerLastName: "Owner",
    },
  ];
  const { groups } = filterOwnerMatchups(
    [matchup],
    teams,
    [],
    "owner-1",
    emptyHistoryFilters,
  );
  const opponent = groups.find((g) => g.key === "opponent")?.options[0];
  assert.equal(opponent?.label, "Rival Owner");
  assert.equal(opponent?.value, "owner-2");
});

void test("local year selection combines records across selected seasons without mutating history", () => {
  const teams: TeamHistoryTeamSummary[] = [
    {
      id: "home",
      ownerId: "owner",
      name: "Home",
      logoUrl: null,
      confAbbr: null,
      ownerFirstName: null,
      ownerLastName: null,
    },
    {
      id: "away",
      ownerId: "opponent",
      name: "Away",
      logoUrl: null,
      confAbbr: null,
      ownerFirstName: null,
      ownerLastName: null,
    },
  ];
  const games: TeamHistoryMatchupSummary[] = [
    {
      id: "one",
      seasonId: "2024",
      weekId: "w1",
      homeTeamId: "home",
      awayTeamId: "away",
      gameType: "CC",
      homeWin: true,
      awayWin: false,
    },
    {
      id: "two",
      seasonId: "2025",
      weekId: "w2",
      homeTeamId: "home",
      awayTeamId: "away",
      gameType: "CC",
      homeWin: false,
      awayWin: true,
    },
    {
      id: "three",
      seasonId: "2026",
      weekId: "w3",
      homeTeamId: "home",
      awayTeamId: "away",
      gameType: "CC",
      tie: true,
    },
  ];
  const original = structuredClone(games);
  const record = (...season: string[]) =>
    filterOwnerMatchups(games, teams, [], "owner", {
      ...emptyHistoryFilters,
      season,
    }).winLossRecord;
  assert.deepEqual(record("2024"), [1, 0, 0]);
  assert.deepEqual(record("2024", "2026"), [1, 0, 1]);
  assert.deepEqual(record(), [1, 1, 1]);
  assert.deepEqual(record("unknown"), [0, 0, 0]);
  assert.deepEqual(
    filterOwnerMatchups(games, teams, [], "", emptyHistoryFilters).schedule,
    [],
  );
  const schedule = buildHistorySchedule({
    matchups: games,
    teams,
    seasons: [{ id: "2025", year: "2025", name: "2025", categories: [] }],
    weeks: [{ id: "w3", weekNum: 1, endDate: null }],
  });
  assert.deepEqual(
    schedule.map((g) => g.id),
    ["two", "three", "one"],
  );
  assert.deepEqual(games, original);
});

void test("playoff rows show only Cup rounds in order with opponent logos and owner-first scores", () => {
  const game: TeamHistoryMatchupSummary = {
    id: "1",
    seasonId: "s",
    weekId: "w",
    homeTeamId: "a",
    awayTeamId: "b",
    gameType: "F",
    homeWin: false,
    awayWin: true,
    homeScore: 3,
    awayScore: 6,
  };
  const games: TeamHistoryMatchupSummary[] = [
    game,
    { ...game, id: "regular", gameType: "CC" },
    {
      ...game,
      id: "semi",
      gameType: "SF",
      homeTeamId: "b",
      awayTeamId: "c",
      homeWin: true,
      awayWin: false,
      homeScore: 7,
      awayScore: 3,
    },
    { ...game, id: "quarter", gameType: "QF", homeTeamId: "d" },
    { ...game, id: "lt", gameType: "LT" },
  ];
  const teams = ["a", "b", "c", "d"].map((id) => ({
    id,
    name: id,
    logoUrl: id + ".png",
    confAbbr: null,
    ownerId: id,
    ownerFirstName: null,
    ownerLastName: null,
  }));
  const result = (id: string, ms: TeamHistoryMatchupSummary[]) =>
    postseason(
      id,
      indexPlayoffs({ matchups: ms, teams }),
      { year: 2026, endDate: "2026-04-19" },
      "2026-12-25",
      false,
    );
  assert.equal(result("b", games).champion, true);
  assert.deepEqual(
    seasonMilestones(["sunview", "president"], result("b", games)),
    ["gshlCup", "president", "sunview"],
  );
  assert.deepEqual(seasonMilestones(["hickory"], result("a", games)), [
    "final",
    "hickory",
  ]);
  assert.deepEqual(seasonMilestones([], result("c", games)), []);
  assert.deepEqual(
    result("b", games).rounds.map((r) => [r.code, r.logoUrl, r.scoreText]),
    [
      ["QF", "d.png", "6-3"],
      ["SF", "c.png", "7-3"],
      ["F", "a.png", "6-3"],
    ],
  );
  assert.equal(result("a", games).rounds[0]?.scoreText, "3-6");
  assert.equal(result("a", games).label, "Eliminated");
  assert.equal(result("other", games).qualified, false);
  assert.equal(result("a", [{ ...game, gameType: "LT" }]).qualified, false);
  const pending = { ...game, awayWin: false };
  assert.equal(historyResult(pending, true), "Pending");
  assert.deepEqual(seasonMilestones([], result("b", [pending])), []);
  assert.equal(historyResult({ ...pending, tie: true }, false), "Tie");
});

void test("future teams are excluded until opening day", () => {
  assert.equal(seasonHasStarted("2027-10-07", "2026-12-25"), false);
  assert.equal(seasonHasStarted("2026-10-07", "2026-10-07"), true);
  assert.equal(seasonHasStarted("", "2026-10-07"), false);
  assert.equal(seasonHasStarted("2025-01-01", "TBD"), false);
  assert.equal(seasonHasStarted(null, "2026-10-07"), false);
  assert.equal(seasonHasStarted("TBD", "2026-10-07"), false);
});
void test("awards restore missing Cup wins and only completed standings estimate playoff berths", () => {
  const season = { year: 2025, endDate: "2025-04-18" };
  const ranks = { overallRk: 9, conferenceRk: 4, wildcardRk: 2 };
  const cup = postseason("a", emptyPlayoffs, season, "2026-12-25", true);
  assert.equal(cup.champion, true);
  assert.equal(cup.qualified, true);
  assert.equal(cup.rounds.length, 0);
  assert.equal(
    postseason("a", emptyPlayoffs, season, "2026-12-25", false, ranks).label,
    "Qualified*",
  );
  assert.equal(
    postseason("a", emptyPlayoffs, season, "2025-01-01", false, ranks)
      .qualified,
    false,
  );
  assert.equal(
    postseason(
      "a",
      emptyPlayoffs,
      { ...season, year: 2018 },
      "2026-12-25",
      false,
      ranks,
    ).qualified,
    false,
  );
});

void test("historical awards retain all milestones without any bracket games", () => {
  assert.deepEqual(seasonMilestones(["president", "gshlCup", "hickory"]), [
    "gshlCup",
    "president",
    "hickory",
  ]);
  assert.deepEqual(seasonMilestones(["sunview"]), ["sunview"]);
  assert.deepEqual(seasonMilestones(["hart"]), []);
});

void test("2019-20 uses the top eight even without a playoff bracket", () => {
  const season = { year: 2020, endDate: "2020-04-18" };
  const label = (overallRk: number) =>
    postseason("a", emptyPlayoffs, season, "2020-04-19", false, {
      overallRk,
      conferenceRk: 1,
      wildcardRk: 1,
    }).label;
  assert.equal(label(8), "Qualified*");
  assert.equal(label(9), "DNP");
  assert.equal(label(0), "DNP");
});

void test("only finished seasons default to DNP without a recorded berth", () => {
  const season = { year: 2025, endDate: "2025-04-18" };
  const ranks = { overallRk: 10, conferenceRk: 5, wildcardRk: null };
  assert.equal(
    postseason("a", emptyPlayoffs, season, "2025-04-19", false, ranks).label,
    "DNP",
  );
  assert.equal(
    postseason("a", emptyPlayoffs, season, "2025-04-01", false, ranks).label,
    "Pending",
  );
  assert.equal(
    postseason("a", emptyPlayoffs, season, "2025-04-19", false).label,
    "DNP",
  );
});

void test("compound filters union choices within groups and intersect groups, including historical owner IDs", () => {
  const teams: TeamHistoryTeamSummary[] = ["a", "b", "c", "old"].map((id) => ({
    id,
    name: id,
    ownerId: id === "old" ? "a" : id,
    ownerFirstName: id,
    ownerLastName: null,
    logoUrl: null,
    confAbbr: null,
  }));
  const seasons = ["1", "2"].map((id) => ({
    id,
    name: id,
    year: id,
    categories: [],
  }));
  const game: TeamHistoryMatchupSummary = {
    id: "q",
    seasonId: "1",
    weekId: "1",
    homeTeamId: "b",
    awayTeamId: "old",
    gameType: "QF",
    awayWin: true,
  };
  const games: TeamHistoryMatchupSummary[] = [
    game,
    {
      ...game,
      id: "s",
      seasonId: "2",
      homeTeamId: "c",
      awayTeamId: "a",
      gameType: "SF",
    },
    { ...game, id: "regular", gameType: "CC" },
    { ...game, id: "home", homeTeamId: "a", awayTeamId: "b" },
    { ...game, id: "pending", awayWin: null },
  ];
  const filters = {
    season: ["1", "2"],
    type: ["QF", "SF"],
    opponent: ["b", "c"],
    venue: ["Away"],
    result: ["Win"],
  };
  const apply = (overrides: Partial<typeof filters>) =>
    filterOwnerMatchups(games, teams, seasons, "a", {
      ...filters,
      ...overrides,
    });
  assert.deepEqual(
    apply({}).schedule.map((g) => g.id),
    ["q", "s"],
  );
  const single = apply({ opponent: ["b"] });
  assert.deepEqual(single.winLossRecord, [1, 0, 0]);
  assert.deepEqual(apply({ result: ["Pending"] }).winLossRecord, [0, 0, 0]);
  assert.deepEqual(single.schedule, [game]);
  assert.deepEqual(
    single.groups
      .find((g) => g.key === "opponent")
      ?.options.map((o) => o.record),
    ["1-0-0", "1-0-0"],
  );
  assert.equal(
    single.groups
      .find((g) => g.key === "opponent")
      ?.options.find((o) => o.value === "c")?.count,
    1,
  );
  assert.equal(
    single.groups
      .find((g) => g.key === "type")
      ?.options.find((o) => o.value === "CC")?.count,
    1,
  );
  assert.equal(apply({ season: ["2"], opponent: ["b"] }).schedule.length, 0);
  assert.equal(
    apply({ result: ["Pending"] })
      .groups.find((g) => g.key === "opponent")
      ?.options.some((o) => o.record),
    false,
  );
  assert.deepEqual(
    apply({ result: ["Pending"] }).schedule.map((g) => g.id),
    ["pending"],
  );
  assert.equal(apply({ result: ["Win", "Pending"] }).schedule.length, 3);
  assert.deepEqual(apply(emptyHistoryFilters).schedule, games);
});

void test("opponent directory includes former owners without games and excludes the selected owner", () => {
  const directory = ["current", "active", "former"].map((ownerId) => ({
    ownerId,
    ownerFirstName: ownerId,
    ownerLastName: "Owner",
    ownerIsActive: ownerId !== "former",
    name: "Club",
    logoUrl: null,
  }));
  const options = filterOwnerMatchups(
    [],
    [],
    [],
    "current",
    emptyHistoryFilters,
    directory,
  ).groups.find((g) => g.key === "opponent")?.options;
  assert.deepEqual(
    options?.map((o) => [o.value, o.active, o.hasGames, o.record]),
    [
      ["active", true, false, undefined],
      ["former", false, false, undefined],
    ],
  );
});
