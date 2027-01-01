import { indexCategories } from "./roster-categories";
import assert from "node:assert/strict";
import test from "node:test";
import type {
  WaiverPlayer,
  WaiverWeeklyScheduleInput,
} from "@gshl-lib/types/waivers";
import {
  buildCurrentWeekDates,
  enrichWaiverPlayerTeams,
  filterWaiverPlayers,
  nextWaiverSort,
  toggleWaiverPosition,
  waiverColumns,
  indexWeeklySchedule,
  sortWaiverPlayers,
} from "./waivers";

const sample: WaiverPlayer[] = [
  {
    playerId: "p1",
    nhlApiId: "1",
    fullName: "John Zebra",
    posGroup: "F",
    nhlPos: ["C", "LW"],
    nhlTeam: ["TOR"],
    currentRating: 64.5,
    overallRating: 64.5,
    currentRank: 180,
    overallRank: 180,
    seasonRating: 78.2,
    seasonRank: 80,
  },
  {
    playerId: "p2",
    nhlApiId: "2",
    fullName: "Alex Adams",
    posGroup: "D",
    nhlPos: ["D"],
    nhlTeam: ["EDM"],
    currentRating: 71.0,
    overallRating: 71.0,
    currentRank: 120,
    overallRank: 120,
    seasonRating: 61.5,
    seasonRank: 210,
  },
];

void test("waiver helpers filter by position and query and sort by overall or active period rating", () => {
  assert.deepEqual(
    filterWaiverPlayers(sample, { positions: ["D"] }).map((p) => p.playerId),
    ["p2"],
  );
  assert.deepEqual(
    filterWaiverPlayers(sample, { query: "tor" }).map((p) => p.playerId),
    ["p1"],
  );
  assert.deepEqual(
    sortWaiverPlayers(sample, "overall").map((p) => p.playerId),
    ["p2", "p1"],
  );
  assert.deepEqual(
    sortWaiverPlayers(sample, "season", {
      ratings: (id) =>
        id === "p1" ? { value: 78.2, rank: 1, group: "F" } : undefined,
    }).map((p) => p.playerId),
    ["p1", "p2"],
  );
  const weekRatings = (id: string) =>
    id === "p2" ? { value: 92, rank: 1, group: "D" as const } : undefined;
  assert.deepEqual(
    sortWaiverPlayers(sample, "season", {
      ratings: weekRatings,
    }).map((p) => p.playerId),
    ["p2", "p1"],
  );
});

void test("enrichWaiverPlayerTeams fills missing nhlTeam from season stats or category report", () => {
  const missingTeam: WaiverPlayer[] = [
    {
      ...sample[0]!,
      playerId: "nikishin",
      nhlApiId: "8482100",
      fullName: "Alexander Nikishin",
      nhlTeam: [],
    },
    {
      ...sample[1]!,
      playerId: "report-only",
      nhlApiId: "8482762",
      fullName: "Simon Edvinsson",
      nhlTeam: [],
    },
  ];
  const enriched = enrichWaiverPlayerTeams(
    missingTeam,
    [{ playerId: "nikishin", nhlTeam: "CAR" }],
    [{ id: 8482762, teams: "DET" }],
  );
  assert.deepEqual(enriched[0]?.nhlTeam, ["CAR"]);
  assert.deepEqual(enriched[1]?.nhlTeam, ["DET"]);
});

void test("weekly schedule helper builds Monday-Sunday dates, counts remaining games, and sorts by games left", () => {
  const week = buildCurrentWeekDates("2026-12-23"); // Wednesday
  assert.equal(week.start, "2026-12-21");
  assert.equal(week.end, "2026-12-27");
  assert.equal(week.dates.length, 7);

  const schedule: WaiverWeeklyScheduleInput = {
    published: true,
    gameWeek: [
      {
        date: "2026-12-22",
        games: [
          {
            gameScheduleState: "OK",
            homeTeam: { abbrev: "EDM" },
            awayTeam: { abbrev: "TOR" },
          },
        ],
      },
      {
        date: "2026-12-23",
        games: [
          {
            gameScheduleState: "OK",
            homeTeam: { abbrev: "TOR" },
            awayTeam: { abbrev: "MTL" },
          },
        ],
      },
      {
        date: "2026-12-26",
        games: [
          {
            gameScheduleState: "OK",
            homeTeam: { abbrev: "TOR" },
            awayTeam: { abbrev: "OTT" },
          },
        ],
      },
    ],
  };

  const { days, remainingByTeam } = indexWeeklySchedule(
    schedule,
    week.dates,
    "2026-12-23",
  );
  assert.equal(days.length, 7);
  assert.equal(days[2]?.today, true);
  assert.equal(days[1]?.past, true);
  assert.equal(remainingByTeam.get("TOR"), 2);
  assert.equal(remainingByTeam.get("EDM"), undefined);

  assert.deepEqual(
    sortWaiverPlayers(sample, "games", { remainingByTeam }).map(
      (p) => p.playerId,
    ),
    ["p1", "p2"],
  );
});

void test("Waivers defaults to skaters and switches exclusively between skaters and goalies", () => {
  const goalie: WaiverPlayer = {
    ...sample[0]!,
    playerId: "p3",
    fullName: "A Goalie",
    posGroup: "G",
    nhlPos: ["G"],
  };
  const players = [...sample, goalie];
  assert.deepEqual(filterWaiverPlayers(players), sample);
  assert.deepEqual(filterWaiverPlayers(players, { query: "goalie" }), []);
  const skaters = toggleWaiverPosition(["LW"], "D");
  assert.deepEqual(skaters, ["LW", "D"]);
  assert.deepEqual(
    filterWaiverPlayers(players, { positions: skaters }),
    sample,
  );
  const goalies = toggleWaiverPosition(skaters, "G");
  assert.deepEqual(goalies, ["G"]);
  assert.deepEqual(filterWaiverPlayers(players, { positions: goalies }), [
    goalie,
  ]);
  assert.deepEqual(filterWaiverPlayers(players, { positions: ["G", "D"] }), [
    goalie,
  ]);
  assert.deepEqual(toggleWaiverPosition(goalies, "G"), []);
  for (const slot of ["C", "LW", "RW", "D"] as const) {
    assert.deepEqual(toggleWaiverPosition(goalies, slot), [slot]);
  }
  assert.deepEqual(toggleWaiverPosition(skaters, "LW"), ["D"]);
  assert.equal(waiverColumns().includes("SV%"), false);
  assert.equal(waiverColumns(skaters).includes("HIT"), true);
  assert.equal(waiverColumns(goalies).includes("HIT"), false);
  assert.equal(waiverColumns(goalies).includes("SV%"), true);
});

void test("waiver columns sort independently, with missing and inapplicable stats last", () => {
  const goalie: WaiverPlayer = {
    ...sample[0]!,
    playerId: "p3",
    fullName: "A Goalie",
    posGroup: "G",
    nhlPos: ["G"],
  };
  const players = Object.freeze([...sample, goalie]);
  const lookup = indexCategories(
    players.map((player, i) => ({
      name: player.fullName,
      id: i,
      teams: "TOR",
      goalie: i === 2,
      values: [0, 0, 0, 0, 0, [10, 0, 99][i]!, [2, 12, 999][i]!],
    })),
  );
  const ids = (sort: ReturnType<typeof nextWaiverSort>) =>
    sortWaiverPlayers(players, sort.key, {
      lookup,
      direction: sort.direction,
    }).map((p) => p.playerId);
  const hits = nextWaiverSort("HIT");
  assert.deepEqual(ids(hits), ["p1", "p2", "p3"]);
  assert.deepEqual(ids(nextWaiverSort("HIT", hits)), ["p2", "p1", "p3"]);
  assert.deepEqual(ids(nextWaiverSort("BLK")), ["p2", "p1", "p3"]);
  assert.equal(ids(nextWaiverSort("SV%"))[0], "p3");
  assert.equal(nextWaiverSort("GAA").direction, "ascending");
  assert.deepEqual(ids(nextWaiverSort("name")), ["p2", "p3", "p1"]);
});
