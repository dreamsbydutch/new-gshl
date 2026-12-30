import assert from "node:assert/strict";
import test from "node:test";

import {
  projectStandingsPowerHistory,
  projectStandingsTeamDetail,
  selectStandingsDetailMatchups,
  selectStandingsPlayerTotalLookupSplits,
  selectStandingsTopPlayerTotals,
} from "./standingsProjection";

void test("category ranks compare numeric strings by category, not input order", () => {
  const teamStats = [
    { gshlTeamId: "team-1", G: "9", A: "30", GAA: "2.1" },
    { gshlTeamId: "team-2", G: "100", A: "10", GAA: "3.2" },
    { gshlTeamId: "team-3", G: "20", A: "20", GAA: "2.5" },
  ];
  const ranks = teamStats.map(({ gshlTeamId }) => {
    const result = projectStandingsTeamDetail({
      teamId: gshlTeamId,
      owner: null,
      conference: null,
      teamStats,
      matchups: [],
      weeks: [],
      opponents: [],
      playerTotals: [],
      players: [],
    });
    return Object.fromEntries(
      result.categoryRanks.map(({ label, rank }) => [label, rank]),
    );
  });
  assert.deepEqual(ranks, [
    { G: 3, A: 1, GAA: 1 },
    { G: 1, A: 3, GAA: 3 },
    { G: 2, A: 2, GAA: 2 },
  ]);
});

void test("category ranks share ties and exclude missing or invalid totals", () => {
  const teamStats = [
    { gshlTeamId: "missing", G: null, A: " ", GAA: "invalid" },
    { gshlTeamId: "selected", G: "0", A: "20", GAA: "2.5" },
    { gshlTeamId: "tied", G: 0, A: 20, GAA: 2.5 },
    { gshlTeamId: "leader", G: 10, A: 30, GAA: 2 },
  ];
  const project = (teamId: string) =>
    projectStandingsTeamDetail({
      teamId,
      owner: null,
      conference: null,
      teamStats,
      matchups: [],
      weeks: [],
      opponents: [],
      playerTotals: [],
      players: [],
    }).categoryRanks;
  for (const teamId of ["selected", "tied"]) {
    assert.ok(project(teamId).every((category) => category.rankedTeams === 3));
    assert.ok(project(teamId).every((category) => category.isTied === true));
    assert.ok(project(teamId).every((category) => category.isLast === true));
    assert.deepEqual(
      project(teamId).map(({ label, rank }) => [label, rank]),
      [
        ["G", 2],
        ["A", 2],
        ["GAA", 2],
      ],
    );
  }
  assert.deepEqual(project("missing"), []);
  assert.ok(project("leader").every((category) => category.isTied === false));
  assert.ok(project("leader").every((category) => category.isLast === false));
});

void test("standings ranks include historical scoring categories", () => {
  const result = projectStandingsTeamDetail({
    teamId: "team-1",
    owner: null,
    conference: null,
    teamStats: [
      {
        gshlTeamId: "team-1",
        PM: "-3",
        PIM: "20",
        SO: "3",
        SV: "500",
        GA: "30",
        SA: "530",
      },
      {
        gshlTeamId: "team-2",
        PM: "-5",
        PIM: "30",
        SO: "1",
        SV: "600",
        GA: "40",
        SA: "640",
      },
    ],
    matchups: [],
    weeks: [],
    opponents: [],
    playerTotals: [],
    players: [],
  });
  assert.deepEqual(
    result.categoryRanks.map(({ label, rank }) => [label, rank]),
    [
      ["+/-", 1],
      ["PIM", 2],
      ["GA", 1],
      ["SV", 2],
      ["SA", 2],
      ["SO", 1],
    ],
  );
});

void test("standings power history strips wide rows and unranked statistics", () => {
  const result = projectStandingsPowerHistory({
    weeks: [
      {
        _id: "week-1",
        weekNum: "1",
        weekType: "RS",
        startDate: Date.UTC(2026, 0, 1),
        endDate: "not-sent",
      },
    ],
    weeklyStats: [
      {
        gshlTeamId: "team-1",
        weekId: "week-1",
        powerRating: "87.5",
        powerStatEwma: "1.2",
        powerEloPre: 1510,
        powerRk: "2",
        G: 20,
      },
      {
        gshlTeamId: "team-2",
        weekId: "week-1",
        powerRating: 80,
        powerRk: null,
      },
    ],
  });

  assert.deepEqual(result, {
    weeks: [
      {
        id: "week-1",
        weekNum: 1,
        weekType: "RS",
        startDate: "2026-01-01",
      },
    ],
    weeklyStats: [
      {
        gshlTeamId: "team-1",
        weekId: "week-1",
        powerRating: 87.5,
        formRating: 98,
        talentRating: null,
        powerTalentModel: null,
        powerTalentDetails: null,
        powerRk: 2,
      },
    ],
  });
});

void test("standings detail selects only the rendered matchup window", () => {
  const weeks = Array.from({ length: 8 }, (_, index) => ({
    _id: `week-${index + 1}`,
    weekNum: index + 1,
  }));
  const matchups = [
    ["game-1", "week-1", true],
    ["game-2", "week-2", true],
    ["game-3", "week-3", true],
    ["game-4", "week-4", false],
    ["game-5", "week-5", false],
    ["game-6", "week-6", false],
    ["game-7", "week-7", false],
    ["game-8", "week-8", false],
  ].map(([id, weekId, isComplete]) => ({
    _id: String(id),
    weekId: String(weekId),
    homeTeamId: "team-1",
    awayTeamId: "opponent-1",
    isComplete: Boolean(isComplete),
  }));

  assert.deepEqual(
    selectStandingsDetailMatchups("team-1", matchups, weeks).map(
      (matchup) => matchup._id,
    ),
    ["game-1", "game-2", "game-3", "game-4", "game-5", "game-6", "game-7"],
  );
  const datedWeeks = weeks.map((week) => ({
    ...week,
    startDate: `2026-01-0${week.weekNum}`,
    endDate: `2026-01-0${week.weekNum}`,
  }));
  assert.deepEqual(
    selectStandingsDetailMatchups(
      "team-1",
      matchups,
      datedWeeks,
      "2026-01-04",
    ).map((game) => game._id),
    ["game-1", "game-2", "game-3", "game-4", "game-5", "game-6", "game-7"],
  );
});

void test("standings detail scopes and orders only the top three player totals", () => {
  const totals = [
    { playerId: "player-1", gshlTeamIds: ["team-1"], Rating: 90, P: 30 },
    { playerId: "player-2", gshlTeamIds: ["team-1"], Rating: 91, P: 20 },
    { playerId: "player-3", gshlTeamIds: ["team-1"], Rating: 90, P: 40 },
    { playerId: "player-4", gshlTeamIds: ["team-1"], Rating: 80, P: 80 },
    { playerId: "other", gshlTeamIds: ["team-2"], Rating: 100, P: 100 },
  ].map((total) => ({ ...total, nhlPos: ["C"], posGroup: "F" }));

  assert.deepEqual(
    selectStandingsTopPlayerTotals("team-1", "franchise-1", totals).map(
      (total) => total.playerId,
    ),
    ["player-2", "player-3", "player-1"],
  );
});

void test("standings detail deduplicates team-bounded total-stat lookups", () => {
  const splits = [
    {
      id: "split-1",
      seasonId: "season-1",
      playerId: "player-1",
      seasonType: "RS",
    },
    {
      id: "duplicate",
      seasonId: "season-1",
      playerId: "player-1",
      seasonType: "RS",
    },
    {
      id: "playoffs",
      seasonId: "season-1",
      playerId: "player-1",
      seasonType: "PO",
    },
    {
      id: "second-player",
      seasonId: "season-1",
      playerId: "player-2",
      seasonType: "RS",
    },
    {
      id: "other-season",
      seasonId: "season-2",
      playerId: "player-3",
      seasonType: "RS",
    },
  ];

  assert.deepEqual(
    selectStandingsPlayerTotalLookupSplits("season-1", splits).map(
      ({ id, playerId, seasonType }) => [id, playerId, seasonType],
    ),
    [
      ["split-1", "player-1", "RS"],
      ["playoffs", "player-1", "PO"],
      ["second-player", "player-2", "RS"],
    ],
  );
});

void test("standings detail projects the complete expanded-card DTO", () => {
  const result = projectStandingsTeamDetail({
    teamId: "team-1",
    today: "2026-01-08",
    seasonEnd: "2026-05-01",
    owner: {
      firstName: "First",
      lastName: "Owner",
      nickName: "Gem",
    },
    conference: { name: "Sunview", abbr: "SV" },
    teamStats: [
      {
        gshlTeamId: "team-1",
        powerRk: 4,
        G: 10,
        A: 20,
        P: 30,
        PPP: 5,
        SOG: 100,
        HIT: 60,
        BLK: 40,
        W: 7,
        GAA: 2.5,
        SVP: 0.91,
      },
      {
        gshlTeamId: "team-2",
        G: 20,
        A: 10,
        P: 40,
        PPP: 4,
        SOG: 90,
        HIT: 70,
        BLK: 30,
        W: 6,
        GAA: 2,
        SVP: 0.92,
      },
      {
        gshlTeamId: "team-3",
        powerRk: 7,
        G: 5,
        A: 30,
        P: 20,
        PPP: 6,
        SOG: 110,
        HIT: 50,
        BLK: 50,
        W: 8,
        GAA: 3,
        SVP: 0.9,
      },
    ],
    matchups: [
      {
        _id: "previous",
        awayRank: 3,
        weekId: "week-1",
        homeTeamId: "team-1",
        awayTeamId: "team-2",
        homeScore: 6,
        awayScore: 4,
        isComplete: true,
      },
      {
        _id: "upcoming",
        homeRank: 15,
        weekId: "week-2",
        homeTeamId: "team-3",
        awayTeamId: "team-1",
        isComplete: false,
      },
    ],
    weeks: [
      { _id: "week-1", weekNum: 1 },
      { _id: "week-2", weekNum: 2 },
    ],
    opponents: [
      { id: "team-2", name: "Bears", logoUrl: "bears.png" },
      { id: "team-3", name: "Comets", logoUrl: null },
    ],
    playerTotals: [
      {
        playerId: "goalie",
        gshlTeamIds: ["team-1"],
        nhlPos: ["G"],
        posGroup: "G",
        Rating: 91,
        W: 5,
      },
      {
        playerId: "skater",
        gshlTeamIds: ["team-1"],
        nhlPos: ["C", "LW"],
        posGroup: "F",
        Rating: 90,
        P: 50,
      },
    ],
    players: [
      { _id: "goalie", fullName: "Goalie One" },
      { _id: "skater", fullName: "Skater One" },
    ],
  });

  assert.equal(result.ownerName, "Gem");
  assert.equal(result.conferenceLabel, "Sunview");
  assert.equal(result.powerRank, 4);
  assert.deepEqual(
    result.categoryRanks.map((category) => [category.label, category.rank]),
    [
      ["G", 2],
      ["A", 2],
      ["P", 2],
      ["PPP", 2],
      ["SOG", 2],
      ["HIT", 2],
      ["BLK", 2],
      ["W", 2],
      ["GAA", 2],
      ["SV%", 2],
    ],
  );
  assert.deepEqual(result.awardRaces, ["Rocket Richard", "Art Ross"]);
  assert.deepEqual(result.previousGames, [
    {
      opponentRank: 3,
      id: "previous",
      isComplete: true,
      venueLabel: "v",
      opponentLogoUrl: "bears.png",
      opponentName: "Bears",
      resultLabel: "W 6-4",
      resultTone: "win",
      weekLabel: "W1",
    },
  ]);
  assert.deepEqual(result.upcomingGames, [
    {
      opponentRank: 7,
      id: "upcoming",
      isComplete: false,
      venueLabel: "@",
      opponentLogoUrl: null,
      opponentName: "Comets",
      resultLabel: "@",
      resultTone: "upcoming",
      weekLabel: "W2",
    },
  ]);
  assert.deepEqual(
    result.topPlayers.map((player) => [
      player.name,
      player.position,
      player.statLabel,
      player.ratingLabel,
    ]),
    [
      ["Goalie One", "G", "5 W", "91.0 RTG"],
      ["Skater One", "C/LW", "50 PTS", "90.0 RTG"],
    ],
  );
});

void test("standings detail resolves home wins, home losses, and streaks on modern vs legacy seasons", () => {
  const weeks = [
    { _id: "week-1", weekNum: 1, weekType: "RS" },
    { _id: "week-2", weekNum: 2, weekType: "RS" },
    { _id: "week-3", weekNum: 3, weekType: "RS" },
  ];
  const opponents = [
    { id: "team-1", name: "Aurora", logoUrl: null },
    { id: "team-2", name: "Bears", logoUrl: null },
  ];
  const matchups = [
    {
      _id: "game-1",
      weekId: "week-1",
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      homeScore: 7,
      awayScore: 3,
      isComplete: true,
    },
    {
      _id: "game-2",
      weekId: "week-2",
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      homeScore: 5,
      awayScore: 5,
      tie: true,
      isComplete: true,
    },
    {
      _id: "game-3",
      weekId: "week-3",
      homeTeamId: "team-2",
      awayTeamId: "team-1",
      homeScore: 4,
      awayScore: 6,
      isComplete: true,
    },
  ];

  const homeModern = projectStandingsTeamDetail({
    teamId: "team-1",
    usesLegacyTies: false,
    owner: null,
    conference: null,
    teamStats: [],
    matchups,
    weeks,
    opponents,
    playerTotals: [],
    players: [],
  });
  assert.deepEqual(
    homeModern.previousGames.map((game) => [game.resultLabel, game.resultTone]),
    [
      ["W 7-3", "win"],
      ["W 5-5", "win"],
      ["W 6-4", "win"],
    ],
  );
  assert.equal(homeModern.streak, "3W");

  const awayModern = projectStandingsTeamDetail({
    teamId: "team-2",
    usesLegacyTies: false,
    owner: null,
    conference: null,
    teamStats: [],
    matchups,
    weeks,
    opponents,
    playerTotals: [],
    players: [],
  });
  assert.deepEqual(
    awayModern.previousGames.map((game) => [game.resultLabel, game.resultTone]),
    [
      ["L 3-7", "loss"],
      ["L 5-5", "loss"],
      ["L 4-6", "loss"],
    ],
  );
  assert.equal(awayModern.streak, "3L");

  const legacyHome = projectStandingsTeamDetail({
    teamId: "team-1",
    usesLegacyTies: true,
    owner: null,
    conference: null,
    teamStats: [],
    matchups: matchups.slice(0, 2),
    weeks: weeks.slice(0, 2),
    opponents,
    playerTotals: [],
    players: [],
  });
  assert.deepEqual(
    legacyHome.previousGames.map((game) => [game.resultLabel, game.resultTone]),
    [
      ["W 7-3", "win"],
      ["T 5-5", "tie"],
    ],
  );
  assert.equal(legacyHome.streak, "1T");
});
