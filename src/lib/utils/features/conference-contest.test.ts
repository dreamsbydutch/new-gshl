import assert from "node:assert/strict";
import test from "node:test";

import {
  aggregateConferenceRatings,
  conferenceRatingRows,
  mergeConferenceViews,
  buildConferenceContestOverallFromSeasonModels,
  buildConferenceContestSeasonViewModel,
  buildConferenceContestSeasonViewModels,
  CONFERENCE_RECENCY_RETENTION,
  getConferenceContestVisibleSeasons,
  projectConferenceContestBrowserView,
} from "./conference-contest";
import {
  type AwardsList as AwardsListType,
  type ConferenceContestSeasonViewModel,
  type GSHLTeam,
  type Matchup,
  type MatchupType as MatchupTypeValue,
  type Season,
  type TeamAward,
} from "@gshl-types";
import { AwardsList, MatchupType } from "../domain/constants";

const now = new Date("2026-01-01T00:00:00.000Z");

const season = (id: string, year: number, isActive = false): Season => ({
  id,
  year,
  name: `${year} Season`,
  categories: [],
  rosterSpots: [],
  startDate: `${year}-01-01`,
  endDate: `${year}-12-31`,
  signingEndDate: `${year}-12-31`,
  isActive,
  usesLegacyTies: true,
  createdAt: now,
  updatedAt: now,
});

const team = (
  id: string,
  seasonId: string,
  confId: string,
  confName: string,
): GSHLTeam => ({
  id,
  seasonId,
  franchiseId: id,
  name: id,
  abbr: id,
  logoUrl: null,
  isActive: true,
  yahooId: null,
  confId,
  confName,
  confAbbr: confId,
  confLogoUrl: null,
  ownerId: id,
  ownerFirstName: id,
  ownerLastName: null,
  ownerNickname: id,
  ownerEmail: null,
  ownerOwing: null,
  ownerIsActive: true,
});

const matchup = (
  id: string,
  seasonId: string,
  homeTeamId: string,
  awayTeamId: string,
  gameType: MatchupTypeValue,
  homeScore: number,
  awayScore: number,
): Matchup => ({
  id,
  seasonId,
  weekId: `${id}-week`,
  homeTeamId,
  awayTeamId,
  gameType,
  homeScore,
  awayScore,
  homeWin: homeScore > awayScore,
  awayWin: awayScore > homeScore,
  tie: homeScore === awayScore,
  isComplete: true,
  createdAt: now,
  updatedAt: now,
});

const award = (
  id: string,
  seasonId: string,
  ownerId: string,
  awardKey: AwardsListType,
): TeamAward => ({
  id,
  seasonId,
  ownerId,
  nomineeIds: [],
  award: awardKey,
  createdAt: now,
  updatedAt: now,
});

void test("builds a complementary neutral rating when evidence is missing", () => {
  const teams = [
    team("left", "s1", "A", "Alpha"),
    team("right", "s1", "B", "Beta"),
  ];
  const result = buildConferenceContestSeasonViewModel({
    season: season("s1", 2026, true),
    matchups: [],
    gshlTeams: teams,
    teamAwards: [],
  });
  assert.ok(result);
  assert.equal(result.ratingByConferenceId.A, 50);
  assert.equal(result.ratingByConferenceId.B, 50);
});

void test("excludes future seasons and puts the current season first", () => {
  const referenceDate = new Date("2026-07-23T00:00:00.000Z");
  const visibleSeasons = getConferenceContestVisibleSeasons(
    [
      season("future", 2027),
      season("current", 2026, true),
      season("recent", 2025),
    ],
    referenceDate,
  );

  assert.deepEqual(
    visibleSeasons.map(({ id }) => id),
    ["current", "recent"],
  );
});

void test("shows an active upcoming season with zero games and a 0-0 record", () => {
  const upcoming = season("upcoming", 2099, true);
  const teams = [
    team("left", "upcoming", "A", "Alpha"),
    team("right", "upcoming", "B", "Beta"),
  ];
  assert.deepEqual(
    getConferenceContestVisibleSeasons([upcoming], new Date("2098-09-22")).map(
      ({ id }) => id,
    ),
    ["upcoming"],
  );
  const models = buildConferenceContestSeasonViewModels({
    seasons: [upcoming],
    gshlTeams: teams,
    matchups: [],
  });
  assert.equal(models.length, 1);
  const view = projectConferenceContestBrowserView({
    overall: buildConferenceContestOverallFromSeasonModels(models),
    seasons: models,
    gshlTeams: [],
    teamAwards: [],
  });
  assert.equal(view.seasons[0]?.gamesPlayedByConferenceId.A, 0);
  assert.deepEqual(view.seasons[0]?.headToHeadRecordByConferenceId.A, {
    wins: 0,
    losses: 0,
    ties: 0,
  });
  assert.ok(view.overall);
});

void test("shows a draft-open preseason before season teams exist", () => {
  const preseason = {
    ...season("preseason", 2026),
    startDate: "2026-10-15",
    draftStartAt: "2026-09-20T23:00:00.000Z",
  };
  const referenceDate = new Date("2026-09-24T12:00:00.000Z");
  const models = buildConferenceContestSeasonViewModels({
    seasons: [preseason],
    gshlTeams: [],
    matchups: [],
    fallbackConferences: [
      { id: "A", name: "Alpha", abbr: "A", logoUrl: null },
      { id: "B", name: "Beta", abbr: "B", logoUrl: null },
    ],
    referenceDate,
  });
  assert.equal(models.length, 1);
  const view = projectConferenceContestBrowserView({
    overall: buildConferenceContestOverallFromSeasonModels(models),
    seasons: models,
    gshlTeams: [],
    teamAwards: [],
  });
  assert.equal(view.seasons[0]?.seasonId, "preseason");
  assert.equal(view.seasons[0]?.gamesPlayedByConferenceId.A, 0);
  assert.deepEqual(view.seasons[0]?.headToHeadRecordByConferenceId.B, {
    wins: 0,
    losses: 0,
    ties: 0,
  });
  assert.ok(view.overall);
});

void test("uses the most recent season first when there is no current season", () => {
  const referenceDate = new Date("2026-07-23T00:00:00.000Z");
  const visibleSeasons = getConferenceContestVisibleSeasons(
    [season("future", 2027), season("recent", 2025), season("old", 2024)],
    referenceDate,
  );

  assert.deepEqual(
    visibleSeasons.map(({ id }) => id),
    ["recent", "old"],
  );
});

void test("awards tied games to the home team and weights leadership awards triple", () => {
  const teams = [
    team("left", "s1", "A", "Alpha"),
    team("right", "s1", "B", "Beta"),
  ];
  const result = buildConferenceContestSeasonViewModel({
    season: season("s1", 2025),
    gshlTeams: teams,
    matchups: [
      {
        ...matchup(
          "live",
          "s1",
          "left",
          "right",
          MatchupType.NON_CONFERENCE,
          0,
          5,
        ),
        isComplete: false,
      },
      matchup("tie", "s1", "left", "right", MatchupType.NON_CONFERENCE, 5, 5),
    ],
    teamAwards: [
      {
        ...award("coach", "s1", "right", AwardsList.JACK_ADAMS),
        teamId: "left",
      },
      award("gm", "s1", "right", AwardsList.GM_OF_THE_YEAR),
      award("conference", "s1", "left", AwardsList.HICKORY),
    ],
  });
  assert.ok(result);
  assert.equal(result.regularSeasonProgress, 0.5);
  assert.equal(result.headToHeadRecordByConferenceId.A?.ties, 0);
  assert.equal(result.headToHeadRecordByConferenceId.B?.losses, 1);
  assert.equal(result.componentsByConferenceId.A?.headToHead, 100);
  assert.equal(result.awardPointsByConferenceId.A, 0);
  assert.equal(result.awardPointsByConferenceId.B, 6);
});

void test("uses a recorded Cup winner without double-counting the completed final", () => {
  const teams = [
    team("left", "s1", "A", "Alpha"),
    team("right", "s1", "B", "Beta"),
  ];
  const result = buildConferenceContestSeasonViewModel({
    season: season("s1", 2025),
    gshlTeams: teams,
    matchups: [
      matchup("final", "s1", "left", "right", MatchupType.FINAL, 8, 4),
    ],
    teamAwards: [award("cup", "s1", "right", AwardsList.GSHL_CUP)],
  });
  assert.ok(result);
  assert.equal(result.championTeamsByConferenceId.A?.length, 0);
  assert.equal(result.championTeamsByConferenceId.B?.length, 1);
  assert.equal(result.awardPointsByConferenceId.B, 0);
  assert.equal(result.componentsByConferenceId.B?.cups, 100);
});

void test("applies exact 85% current-form retention and equal all-time weighting", () => {
  const makeRatingSeason = (year: number, leftRating: number) =>
    ({
      seasonYear: year,
      leftConference: { id: "A", name: "Alpha", abbr: "A", logoUrl: null },
      rightConference: { id: "B", name: "Beta", abbr: "B", logoUrl: null },
      ratingByConferenceId: { A: leftRating, B: 100 - leftRating },
      componentsByConferenceId: {
        A: {
          headToHead: leftRating,
          playoffs: leftRating,
          cups: leftRating,
          awards: leftRating,
        },
        B: {
          headToHead: 100 - leftRating,
          playoffs: 100 - leftRating,
          cups: 100 - leftRating,
          awards: 100 - leftRating,
        },
      },
    }) as unknown as ConferenceContestSeasonViewModel;
  const prior = { ...makeRatingSeason(2025, 20), regularSeasonProgress: 1 };
  const partial = { ...makeRatingSeason(2026, 80), regularSeasonProgress: 0.5 };
  const future = { ...makeRatingSeason(2027, 50), regularSeasonProgress: 0 };
  assert.deepEqual(conferenceRatingRows([future]), []);
  const blended = aggregateConferenceRatings([future, partial, prior])!;
  assert.equal(blended.allTimeRating.ratingByConferenceId.A, 40);
  assert.equal(
    blended.currentRating.ratingByConferenceId.A,
    (40 + 20 * 0.85) / (0.5 + 0.85),
  );
  assert.deepEqual(conferenceRatingRows([future, partial, prior]), [
    { label: "Current GM Rating", left: 42.2, right: 57.8 },
    { label: "All-time GM Rating", left: 40, right: 60 },
  ]);
  const result = aggregateConferenceRatings([
    makeRatingSeason(2026, 80),
    makeRatingSeason(2025, 20),
  ]);
  assert.ok(result);
  const expectedCurrent =
    (80 + 20 * CONFERENCE_RECENCY_RETENTION) /
    (1 + CONFERENCE_RECENCY_RETENTION);
  assert.equal(result.currentRating.ratingByConferenceId.A, expectedCurrent);
  assert.equal(result.allTimeRating.ratingByConferenceId.A, 50);
  assert.equal(
    (result.currentRating.ratingByConferenceId.A ?? 0) +
      (result.currentRating.ratingByConferenceId.B ?? 0),
    100,
  );
});

void test("projects historical arrays into the exact browser counts", () => {
  const teams = [
    team("left", "s1", "A", "Alpha"),
    team("right", "s1", "B", "Beta"),
  ];
  const seasonModel = buildConferenceContestSeasonViewModel({
    season: season("s1", 2025),
    gshlTeams: teams,
    matchups: [
      matchup(
        "quarter",
        "s1",
        "left",
        "right",
        MatchupType.QUARTER_FINAL,
        7,
        4,
      ),
      matchup("final", "s1", "left", "right", MatchupType.FINAL, 8, 5),
    ],
    teamAwards: [
      award("cup", "s1", "left", AwardsList.GSHL_CUP),
      award("coach", "s1", "right", AwardsList.JACK_ADAMS),
    ],
  });
  assert.ok(seasonModel);
  const overall = buildConferenceContestOverallFromSeasonModels([seasonModel]);
  assert.ok(overall);

  const browser = projectConferenceContestBrowserView({
    overall,
    seasons: [seasonModel],
    gshlTeams: teams,
    teamAwards: [award("coach", "s1", "right", AwardsList.JACK_ADAMS)],
  });
  const projectedSeason = browser.seasons[0];
  assert.ok(projectedSeason);
  assert.equal(projectedSeason.playoffTeamsByConferenceId.A, 1);
  assert.equal(projectedSeason.finalistsByConferenceId.A, 1);
  assert.equal(projectedSeason.championsByConferenceId.A, 1);
  assert.equal(projectedSeason.awardsByConferenceId.B, 1);
  assert.equal(
    "championTeamsByConferenceId" in projectedSeason,
    false,
    "full team arrays must not cross the browser boundary",
  );
  assert.equal(browser.overall?.coachAwardsByConferenceId.B, 1);
  const cup = browser.overall?.trophies.find(
    (row) => row.award === AwardsList.GSHL_CUP,
  );
  assert.equal(
    cup?.winnersByConferenceId.A?.length,
    1,
    "recorded Cup and final are counted once",
  );
  assert.equal(cup?.winnersByConferenceId.A?.[0]?.teamName, "left");
  const coach = browser.overall?.trophies.find(
    (row) => row.award === AwardsList.JACK_ADAMS,
  );
  assert.equal(coach?.winnersByConferenceId.B?.[0]?.teamName, "right");
  assert.equal(
    browser.overall ? "currentRating" in browser.overall : true,
    false,
    "unused aggregate rating structures must stay server-side",
  );
});

void test("trophy winners follow season membership and owner attribution, newest first", () => {
  const teams = [
    {
      ...team("old", "s1", "A", "Alpha"),
      ownerId: "owner",
      name: "Old name",
      logoUrl: "/old.png",
    },
    {
      ...team("new", "s2", "B", "Beta"),
      ownerId: "owner",
      name: "New name",
      logoUrl: "/new.png",
    },
    team("other1", "s1", "B", "Beta"),
    team("other2", "s2", "A", "Alpha"),
  ];
  const awards = [
    {
      ...award("one", "s1", "old", AwardsList.HART),
      ownerId: "owner",
      teamId: "other1",
    },
    { ...award("two", "s2", "new", AwardsList.HART), ownerId: "owner" },
    {
      ...award("conference", "s1", "old", AwardsList.HICKORY),
      ownerId: "owner",
    },
  ];
  const models = buildConferenceContestSeasonViewModels({
    seasons: [season("s1", 2024), season("s2", 2025)],
    gshlTeams: teams,
    teamAwards: awards,
    matchups: [],
  });
  const view = projectConferenceContestBrowserView({
    overall: buildConferenceContestOverallFromSeasonModels(models),
    seasons: models,
    gshlTeams: teams,
    teamAwards: awards,
  });
  const hart = view.overall?.trophies.find(
    (row) => row.award === AwardsList.HART,
  );
  assert.deepEqual(
    hart?.winnersByConferenceId.A?.map((row) => [row.teamName, row.logoUrl]),
    [["Old name", "/old.png"]],
  );
  assert.deepEqual(
    hart?.winnersByConferenceId.B?.map((row) => row.teamName),
    ["New name"],
  );
  assert.equal(
    view.overall?.trophies.find((row) => row.award === AwardsList.HICKORY)
      ?.winnersByConferenceId.A?.length,
    1,
  );
});

void test("separate historical and current projections preserve the combined view", () => {
  const seasons = [season("a", 2025), season("b", 2024)];
  const gshlTeams = seasons.flatMap((s) => [
    team(s.id + "1", s.id, "A", "Alpha"),
    team(s.id + "2", s.id, "B", "Beta"),
  ]);
  const models = buildConferenceContestSeasonViewModels({
    seasons,
    gshlTeams,
    matchups: seasons.map((s) =>
      matchup(
        s.id,
        s.id,
        s.id + "1",
        s.id + "2",
        MatchupType.NON_CONFERENCE,
        6,
        2,
      ),
    ),
  });
  assert.equal(models.length, 2);
  const project = (rows: typeof models) =>
    projectConferenceContestBrowserView({
      overall: buildConferenceContestOverallFromSeasonModels(rows),
      seasons: rows,
      gshlTeams,
      teamAwards: [],
    });
  assert.deepEqual(
    mergeConferenceViews(project(models.slice(0, 1)), project(models.slice(1))),
    project(models),
  );
});
