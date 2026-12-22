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
  getWaiverSortOptions,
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
    overallRating: 64.5,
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
    overallRating: 71.0,
    overallRank: 120,
    seasonRating: 61.5,
    seasonRank: 210,
  },
];

void test("waiver helpers filter by position and query and sort by overall or active period rating", () => {
  assert.deepEqual(
    filterWaiverPlayers(sample, { position: "D" }).map((p) => p.playerId),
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
    sortWaiverPlayers(sample, "season").map((p) => p.playerId),
    ["p1", "p2"],
  );
  const weekRatings = (id: string) =>
    id === "p2" ? { value: 92, rank: 1, group: "D" as const } : undefined;
  assert.deepEqual(
    sortWaiverPlayers(sample, "season", weekRatings, "week").map(
      (p) => p.playerId,
    ),
    ["p2", "p1"],
  );
  assert.equal(getWaiverSortOptions("fortnight").season, "Last 2 weeks rating");
  assert.equal(getWaiverSortOptions("month").season, "Last month rating");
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
    sortWaiverPlayers(sample, "games", undefined, "season", remainingByTeam).map(
      (p) => p.playerId,
    ),
    ["p1", "p2"],
  );
});
