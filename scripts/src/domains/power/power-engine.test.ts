import { ratePowerUpdates } from "./team-power";
import assert from "node:assert/strict";
import test from "node:test";
import type { DatabaseRecord } from "@gshl-lib/data/records";
import {
  runLegacyPowerDiagnosticsFixture,
  type PowerRankingFixtureData,
} from "./power-engine";

const seasonId = "season-1";

function week(
  id: string,
  weekNum: number,
  startDate: string,
  endDate: string,
  isActive = false,
): DatabaseRecord {
  return {
    id,
    seasonId,
    weekNum,
    weekType: "RS",
    startDate,
    endDate,
    isActive,
  };
}

function teamWeek(
  weekId: string,
  teamId: string,
  value: number,
): DatabaseRecord {
  return {
    seasonId,
    weekId,
    gshlTeamId: teamId,
    GP: 10,
    G: value,
    A: value,
    P: value,
    PM: value,
    PPP: value,
    SOG: value,
    HIT: value,
    BLK: value,
    W: value,
    GAA: value ? 2 : 5,
    SVP: value ? 0.92 : 0.88,
  };
}

function matchup(
  id: string,
  weekId: string,
  homeScore: number,
  awayScore: number,
): DatabaseRecord {
  return {
    id,
    seasonId,
    weekId,
    homeTeamId: "team-a",
    awayTeamId: "team-b",
    gameType: "CC",
    homeScore,
    awayScore,
    homeWin: homeScore > awayScore,
    awayWin: awayScore > homeScore,
    tie: homeScore === awayScore,
    isComplete: weekId !== "week-3",
  };
}

function fixture(
  activeValue: number,
  activeHomeScore: number,
): PowerRankingFixtureData {
  return {
    seasons: [
      {
        id: seasonId,
        year: 2026,
        startDate: "2026-07-01",
        endDate: "2026-08-31",
        isActive: true,
      },
    ],
    weeks: [
      week("week-1", 1, "2026-07-01", "2026-07-07"),
      week("week-2", 2, "2026-07-08", "2026-07-14"),
      week("week-3", 3, "2026-07-21", "2026-07-27", true),
      week("week-4", 4, "2026-08-01", "2026-08-07"),
    ],
    franchises: [
      { id: "franchise-a", ownerId: "owner-a" },
      { id: "franchise-b", ownerId: "owner-b" },
    ],
    teams: [
      {
        id: "team-a",
        seasonId,
        franchiseId: "franchise-a",
      },
      {
        id: "team-b",
        seasonId,
        franchiseId: "franchise-b",
      },
    ],
    teamWeeks: [
      teamWeek("week-1", "team-a", 10),
      teamWeek("week-1", "team-b", 1),
      teamWeek("week-2", "team-a", 8),
      teamWeek("week-2", "team-b", 2),
      teamWeek("week-3", "team-a", activeValue),
      teamWeek("week-3", "team-b", 1),
    ],
    matchups: [
      matchup("matchup-1", "week-1", 8, 3),
      matchup("matchup-2", "week-2", 7, 4),
      matchup("matchup-3", "week-3", activeHomeScore, 2),
    ],
  };
}

function rowByTeamWeek(
  rows: DatabaseRecord[],
  weekId: string,
  teamId: string,
): DatabaseRecord {
  const row = rows.find(
    (candidate) =>
      candidate.weekId === weekId && candidate.gshlTeamId === teamId,
  );
  assert.ok(row);
  return row;
}

void test("Elo seeds use 75 points of talent and 35 points of history per Z", async () => {
  const input = fixture(4, 4);
  input.seasons.unshift({ id: "prior", year: 2025 });
  input.weeks.unshift({
    id: "prior-week",
    seasonId: "prior",
    weekType: "RS",
    endDate: "2025-12-31",
  });
  for (const [suffix, rating, signal] of [
    ["a", 80, 1],
    ["b", 40, -1],
  ] as const) {
    input.teams.push({
      id: `prior-${suffix}`,
      seasonId: "prior",
      franchiseId: `franchise-${suffix}`,
    });
    input.teamWeeks!.push({
      seasonId: "prior",
      weekId: "prior-week",
      gshlTeamId: `prior-${suffix}`,
      powerComposite: signal,
    });
    (input.playerNhlRows ??= []).push({
      seasonId: "prior",
      playerId: suffix,
      overallRating: rating,
      GP: 82,
      G: rating,
      nhlPos: ["C"],
      posGroup: "F",
    });
    (input.playerDays ??= []).push({
      seasonId,
      weekId: "week-1",
      date: "2026-07-01",
      gshlTeamId: `team-${suffix}`,
      playerId: suffix,
    });
  }
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-07-25",
  });
  assert.equal(
    rowByTeamWeek(result.weekUpdates!, "week-1", "team-a").powerEloPre,
    1610,
  );
  assert.equal(
    rowByTeamWeek(result.weekUpdates!, "week-1", "team-b").powerEloPre,
    1390,
  );
  const row = rowByTeamWeek(result.weekUpdates!, "week-2", "team-a");
  assert.ok(
    Math.abs(
      Number(row.powerComposite) -
        (0.2 + 0.8 * (0.75 * Number(row.powerStatEwma) + 0.15 + 0.1)),
    ) < 1e-10,
  );
});

void test("the first completed week supplies the full observed form signal", async () => {
  const result = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    fixture(4, 4),
    {
      todayDate: "2026-07-25",
    },
  );
  const row = rowByTeamWeek(result.weekUpdates!, "week-2", "team-a");
  assert.ok(Number(row.powerStatScore) > 0);
  assert.equal(row.powerStatEwma, row.powerStatScore);
});

void test("completed form normalizes four-week half-life weights across every season week", async () => {
  const input = fixture(0, 1);
  input.weeks[2]!.isActive = false;
  input.weeks[3]!.isActive = true;
  input.matchups!.find((row) => row.weekId === "week-3")!.isComplete = true;
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-08-02",
  });
  const rows = result.weekUpdates!;
  const first = rowByTeamWeek(rows, "week-2", "team-a");
  const second = rowByTeamWeek(rows, "week-3", "team-a");
  const third = rowByTeamWeek(rows, "week-4", "team-a");
  const firstScore = Number(first.powerStatScore);
  const secondScore = Number(second.powerStatScore);
  const thirdScore = Number(third.powerStatScore);
  const decay = Math.pow(0.5, 1 / 4);
  assert.ok(
    Math.abs(
      Number(second.powerStatEwma) -
        (firstScore * decay + secondScore) / (decay + 1),
    ) < 1e-10,
  );
  assert.ok(
    Math.abs(
      Number(third.powerStatEwma) -
        (firstScore * decay ** 2 + secondScore * decay + thirdScore) /
          (decay ** 2 + decay + 1),
    ) < 1e-10,
  );
  assert.ok(thirdScore < 0);
});

void test("empty completed weeks do not dilute observed season performance", async () => {
  const input = fixture(4, 4);
  input.teamWeeks = input.teamWeeks!.filter((row) => row.weekId !== "week-2");
  input.matchups = input.matchups!.filter((row) => row.weekId !== "week-2");
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-07-25",
  });
  for (const teamId of ["team-a", "team-b"]) {
    const first = rowByTeamWeek(result.weekUpdates!, "week-2", teamId);
    const following = rowByTeamWeek(result.weekUpdates!, "week-3", teamId);
    assert.equal(following.powerStatEwma, first.powerStatScore);
  }
});

void test("an empty week ages older evidence when the next completed performance arrives", async () => {
  const input = fixture(0, 1);
  input.teamWeeks = input.teamWeeks!.filter((row) => row.weekId !== "week-2");
  input.matchups = input.matchups!.filter((row) => row.weekId !== "week-2");
  input.weeks[2]!.isActive = false;
  input.weeks[3]!.isActive = true;
  input.matchups!.find((row) => row.weekId === "week-3")!.isComplete = true;
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-08-02",
  });
  const first = rowByTeamWeek(result.weekUpdates!, "week-2", "team-a");
  const latest = rowByTeamWeek(result.weekUpdates!, "week-4", "team-a");
  const expected =
    (Number(first.powerStatScore) * Math.SQRT1_2 +
      Number(latest.powerStatScore)) /
    (1 + Math.SQRT1_2);
  assert.ok(Math.abs(Number(latest.powerStatEwma) - expected) < 1e-10);
});

void test("recent form stays responsive late in the season while the oldest week still counts", async () => {
  async function ratingAfter(
    completed: number,
    upset: boolean,
    upsetIndex = completed - 1,
  ): Promise<number> {
    const input = fixture(4, 4);
    input.seasons[0]!.categories = ["G"];
    input.weeks = Array.from({ length: completed + 1 }, (_, index) => {
      const start = new Date(Date.UTC(2026, 6, 1 + index * 7));
      const end = new Date(Date.UTC(2026, 6, 7 + index * 7));
      return week(
        `sample-${index}`,
        index + 1,
        start.toISOString().slice(0, 10),
        end.toISOString().slice(0, 10),
        index === completed,
      );
    });
    input.matchups = [];
    input.teamWeeks = input.weeks
      .slice(0, completed)
      .flatMap((entry, index) => [
        teamWeek(
          String(entry.id),
          "team-a",
          upset && index === upsetIndex ? 0 : 10,
        ),
        teamWeek(String(entry.id), "team-b", 1),
      ]);
    const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
      todayDate: String(input.weeks[completed]!.startDate),
    });
    return Number(
      rowByTeamWeek(result.weekUpdates!, `sample-${completed}`, "team-a")
        .powerRating,
    );
  }
  const earlyMovement =
    (await ratingAfter(1, false)) - (await ratingAfter(1, true));
  const lateMovement =
    (await ratingAfter(10, false)) - (await ratingAfter(10, true));
  const oldestMovement =
    (await ratingAfter(10, false)) - (await ratingAfter(10, true, 0));
  const weightMass = Array.from(
    { length: 10 },
    (_, age) => Math.pow(0.5, 1 / 4) ** age,
  ).reduce((sum, weight) => sum + weight, 0);
  assert.ok(earlyMovement > 0);
  assert.ok(Math.abs(earlyMovement / lateMovement - weightMass) < 1e-10);
  assert.ok(lateMovement / earlyMovement > 0.19);
  assert.ok(oldestMovement > 0, "oldest season evidence is never dropped");
  assert.ok(
    Math.abs(oldestMovement / lateMovement - Math.pow(0.5, 1 / 4) ** 9) < 1e-10,
  );
});

void test("forfeited goalie categories lower next-week form instead of disappearing", async () => {
  const input = fixture(4, 4);
  for (const row of input.teamWeeks ?? []) {
    row.W = 2;
    row.GAA = 3;
    row.SVP = 0.9;
  }
  const qualified = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-07-25",
  });
  const forfeited = structuredClone(input);
  const row = forfeited.teamWeeks!.find(
    (row) => row.weekId === "week-1" && row.gshlTeamId === "team-a",
  )!;
  row.W = "";
  row.GAA = "";
  row.SVP = "";
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, forfeited, {
    todayDate: "2026-07-25",
  });
  const before = rowByTeamWeek(qualified.weekUpdates!, "week-2", "team-a");
  const after = rowByTeamWeek(result.weekUpdates!, "week-2", "team-a");
  assert.ok(
    Math.abs(
      Number(before.powerStatScore) - Number(after.powerStatScore) - 0.375,
    ) < 1e-10,
  );
  assert.ok(Number(after.powerRating) < Number(before.powerRating));
  assert.equal(
    rowByTeamWeek(result.weekUpdates!, "week-1", "team-a").powerRating,
    rowByTeamWeek(qualified.weekUpdates!, "week-1", "team-a").powerRating,
  );
});

void test("one poor week does not erase an established run of strong play", async () => {
  const input = fixture(0, 1);
  input.weeks[2]!.isActive = false;
  input.weeks[3]!.isActive = true;
  const loss = input.matchups!.find((row) => row.weekId === "week-3")!;
  loss.isComplete = true;
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, input, {
    todayDate: "2026-08-02",
  });
  const a = rowByTeamWeek(result.weekUpdates!, "week-4", "team-a");
  const b = rowByTeamWeek(result.weekUpdates!, "week-4", "team-b");
  assert.ok(Number(a.powerStatScore) < 0);
  assert.ok(Number(a.powerRating) > Number(b.powerRating));
});

void test("publishes only completed and active start-of-week snapshots", async () => {
  const result = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    fixture(4, 4),
    {
      todayDate: "2026-07-25",
    },
  );
  const rows = result.weekUpdates ?? [];

  assert.equal(rows.length, 6);
  assert.equal(
    rows.some((row) => row.weekId === "week-4"),
    false,
  );

  const weekOneA = rowByTeamWeek(rows, "week-1", "team-a");
  const weekOneB = rowByTeamWeek(rows, "week-1", "team-b");
  assert.equal(weekOneA.powerRating, 50);
  assert.equal(weekOneB.powerRating, 50);
  assert.equal(weekOneA.powerStatScore, 0);
  assert.equal(weekOneA.powerStatEwma, 0);

  const weekTwoA = rowByTeamWeek(rows, "week-2", "team-a");
  const weekTwoB = rowByTeamWeek(rows, "week-2", "team-b");
  assert.ok(Number(weekTwoA.powerRating) > Number(weekTwoB.powerRating));
  assert.ok(Number(weekTwoA.powerStatScore) > Number(weekTwoB.powerStatScore));
  assert.ok(Number(weekTwoA.powerStatEwma) > Number(weekTwoB.powerStatEwma));
  assert.ok(Number(weekTwoA.gmLadderRating) > Number(weekTwoB.gmLadderRating));
  assert.ok(Number(weekTwoA.powerElo) > Number(weekTwoB.powerElo));
});

void test("active-week play cannot change that week's rating", async () => {
  const quiet = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    fixture(3, 3),
    {
      todayDate: "2026-07-25",
    },
  );
  const dominant = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    fixture(100, 20),
    {
      todayDate: "2026-07-25",
    },
  );
  const quietRows = quiet.weekUpdates ?? [];
  const dominantRows = dominant.weekUpdates ?? [];

  for (const teamId of ["team-a", "team-b"]) {
    const quietWeek = rowByTeamWeek(quietRows, "week-3", teamId);
    const dominantWeek = rowByTeamWeek(dominantRows, "week-3", teamId);
    assert.equal(dominantWeek.powerRating, quietWeek.powerRating);
    assert.equal(dominantWeek.powerRk, quietWeek.powerRk);
    assert.equal(dominantWeek.powerComposite, quietWeek.powerComposite);
  }
});

void test("matchup ranks use the entering-week power order", async () => {
  const result = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    fixture(4, 4),
    {
      todayDate: "2026-07-25",
    },
  );
  const rows = result.weekUpdates ?? [];
  const matchups = result.matchupUpdates ?? [];
  const weekTwoMatchup = matchups.find((row) => row.id === "matchup-2");
  assert.ok(weekTwoMatchup);
  assert.equal(
    weekTwoMatchup.homeRank,
    rowByTeamWeek(rows, "week-2", "team-a").powerRk,
  );
  assert.equal(
    weekTwoMatchup.awayRank,
    rowByTeamWeek(rows, "week-2", "team-b").powerRk,
  );
});

void test("current-season awards cannot leak into weekly GM snapshots", async () => {
  const data = fixture(4, 4);
  data.teamAwards = [
    {
      id: "future-award",
      seasonId,
      ownerId: "owner-a",
      award: "gshlCup",
    },
  ];
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const rows = result.weekUpdates ?? [];

  assert.equal(
    rowByTeamWeek(rows, "week-1", "team-a").gmLadderRating,
    rowByTeamWeek(rows, "week-1", "team-b").gmLadderRating,
  );
});

void test("completed prior-season awards seed the next season", async () => {
  const data = fixture(4, 4);
  data.seasons.unshift({
    id: "season-0",
    year: 2025,
    startDate: "2025-01-01",
    endDate: "2025-12-31",
    isActive: false,
  });
  data.teamAwards = [
    {
      id: "prior-award",
      seasonId: "season-0",
      ownerId: "owner-a",
      award: "gshlCup",
    },
  ];
  const result = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const rows = result.weekUpdates ?? [];

  assert.ok(
    Number(rowByTeamWeek(rows, "week-1", "team-a").gmLadderRating) >
      Number(rowByTeamWeek(rows, "week-1", "team-b").gmLadderRating),
  );
});

void test("equal NHL overalls and availability give equal talent despite different weekly results", async () => {
  const data = fixture(4, 4);
  data.seasons.unshift({
    id: "season-0",
    year: 2025,
    startDate: "2025-01-01",
    endDate: "2025-12-31",
    isActive: false,
  });
  data.playerNhlRows = [
    {
      seasonId: "season-0",
      playerId: "player-a",
      overallRating: 50,
    },
    {
      seasonId: "season-0",
      playerId: "player-b",
      overallRating: 50,
    },
  ];
  data.playerDays = [
    {
      seasonId,
      weekId: "week-1",
      date: "2026-07-01",
      gshlTeamId: "team-a",
      playerId: "player-a",
    },
    {
      seasonId,
      weekId: "week-1",
      date: "2026-07-01",
      gshlTeamId: "team-b",
      playerId: "player-b",
    },
    {
      seasonId,
      weekId: "week-2",
      date: "2026-07-08",
      gshlTeamId: "team-a",
      playerId: "player-a",
    },
    {
      seasonId,
      weekId: "week-2",
      date: "2026-07-08",
      gshlTeamId: "team-b",
      playerId: "player-b",
    },
  ];
  for (const row of data.playerDays ?? []) {
    row.nhlPos = ["C"];
    row.posGroup = "F";
    row.GP = 1;
    row.G =
      row.weekId === "week-1"
        ? row.playerId === "player-a"
          ? 3
          : 0
        : row.playerId === "player-a"
          ? 0
          : 100;
  }
  data.playerWeeks = [
    {
      seasonId,
      weekId: "week-1",
      playerId: "player-a",
      Rating: 100,
      GP: 10,
    },
    {
      seasonId,
      weekId: "week-1",
      playerId: "player-b",
      Rating: 20,
      GP: 10,
    },
    {
      seasonId,
      weekId: "week-2",
      playerId: "player-a",
      Rating: 1,
      GP: 10,
    },
    {
      seasonId,
      weekId: "week-2",
      playerId: "player-b",
      Rating: 120,
      GP: 10,
    },
  ];

  const result = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const rows = result.weekUpdates ?? [];
  assert.equal(
    rowByTeamWeek(rows, "week-1", "team-a").powerTalent,
    rowByTeamWeek(rows, "week-1", "team-b").powerTalent,
  );
  assert.equal(
    rowByTeamWeek(rows, "week-2", "team-a").powerTalent,
    rowByTeamWeek(rows, "week-2", "team-b").powerTalent,
  );
});

void test("category contribution totals cannot enter the legacy NHL talent blend", async () => {
  const data = fixture(4, 4);
  data.seasons.unshift({
    id: "season-0",
    year: 2025,
    startDate: "2025-01-01",
    endDate: "2025-12-31",
    isActive: false,
  });
  data.playerNhlRows = ["a", "b"].map((p) => ({
    seasonId: "season-0",
    playerId: `player-${p}`,
    overallRating: p === "a" ? 65 : 45,
  }));
  data.playerDays = data.weeks.flatMap((w) =>
    ["a", "b"].map((p) => ({
      seasonId,
      weekId: w.id,
      date: w.startDate,
      gshlTeamId: `team-${p}`,
      playerId: `player-${p}`,
    })),
  );
  data.playerWeeks = data.weeks.flatMap((w) =>
    ["a", "b"].map((p) => ({
      seasonId,
      weekId: w.id,
      playerId: `player-${p}`,
      GP: 10,
      Rating: p === "a" ? -5000 : 50000,
      ratingVersion: "gshl-category-impact-v3-market-v1",
    })),
  );
  const versioned = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const withoutWeeklyTalent = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    { ...data, playerWeeks: [] },
    { todayDate: "2026-07-25" },
  );
  assert.equal(
    JSON.stringify(
      versioned.weekUpdates?.map((r) => [
        r.weekId,
        r.gshlTeamId,
        r.powerTalent,
      ]),
    ),
    JSON.stringify(
      withoutWeeklyTalent.weekUpdates?.map((r) => [
        r.weekId,
        r.gshlTeamId,
        r.powerTalent,
      ]),
    ),
  );
});

void test("no-activity and inactive franchises still receive neutral snapshots", async () => {
  const data = fixture(4, 4);
  data.teamWeeks = [];
  data.matchups = [
    {
      id: "missing-score-1",
      seasonId,
      weekId: "week-1",
      homeTeamId: "team-a",
      awayTeamId: "team-b",
      gameType: "CC",
      isComplete: true,
    },
    {
      id: "missing-score-2",
      seasonId,
      weekId: "week-2",
      homeTeamId: "team-a",
      awayTeamId: "team-b",
      gameType: "CC",
      isComplete: true,
    },
  ];
  data.franchises = data.franchises.map((franchise) => ({
    ...franchise,
    isActive: false,
  }));

  const result = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const rows = result.weekUpdates ?? [];

  assert.equal(rows.length, 6);
  for (const row of rows) {
    assert.equal(row.powerRating, 50);
    assert.equal(row.gmLadderRating, 250);
    assert.equal(row.powerStatScore, 0);
    assert.equal(row.powerStatEwma, 0);
  }
});

void test("filtered playoff rebuilds replay completed regular-season state", async () => {
  const data = fixture(4, 4);
  const playoffWeek = data.weeks.find((row) => row.id === "week-3");
  assert.ok(playoffWeek);
  playoffWeek.weekType = "PO";

  const result = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
    weekTypes: ["PO"],
  });
  const rows = result.weekUpdates ?? [];

  assert.equal(rows.length, 2);
  assert.ok(
    Number(rowByTeamWeek(rows, "week-3", "team-a").powerRating) >
      Number(rowByTeamWeek(rows, "week-3", "team-b").powerRating),
  );
});

void test("unchanged inputs replay deterministically", async () => {
  const data = fixture(4, 4);
  const first = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });
  const second = await runLegacyPowerDiagnosticsFixture(seasonId, data, {
    todayDate: "2026-07-25",
  });

  assert.equal(JSON.stringify(second), JSON.stringify(first));
});

void test("engine eligibility feeds the published grades without legacy rating fields", async () => {
  const data = fixture(9, 5);
  const categories = [
    "G",
    "A",
    "P",
    "PPP",
    "SOG",
    "HIT",
    "BLK",
    "W",
    "GAA",
    "SVP",
    "SO",
  ];
  const season = { ...data.seasons[0]!, categories };
  const projections = data.teams.map((team, i) => ({
    teamId: String(team.id),
    rosterScore: i,
    ownerScore: i,
  }));
  const teamWeeks = data.teamWeeks!.map((row) => ({
    ...row,
    performanceRating: 60,
    performanceImpact: 0.5,
  }));
  const matchups = data.matchups!.map((game) => ({
    ...game,
    previewRating: 42,
  }));
  const todayDate = "2026-07-21";
  const result = await runLegacyPowerDiagnosticsFixture(
    seasonId,
    { ...data, seasons: [season], teamWeeks, matchups },
    { todayDate },
  );
  const rated = ratePowerUpdates(result, {
    ...data,
    season,
    teamWeeks,
    matchups,
    projections,
    todayDate,
    afterWeekId: "week-2",
  });
  const games = rated.matchupUpdates!;
  assert.equal(games.length, 3);
  assert.equal(games[0]!.previewRating, 42);
  assert.equal(games[0]!.performanceRating, 39 + 35 * (1 - 5 / 11));
  assert.equal(games[2]!.performanceRating, null);
  assert.notEqual(games[2]!.previewRating, 42);
  assert.ok(games.every((game) => !("ratingPre" in game || "rating" in game)));
});
