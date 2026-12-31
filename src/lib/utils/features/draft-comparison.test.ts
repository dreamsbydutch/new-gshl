import assert from "node:assert/strict";
import test from "node:test";
import {
  careerDraftProfile,
  draftedSeasons,
  draftFinish,
  draftHistoryByYear,
  draftYear,
  draftReviewOptions,
  draftNeighbors,
  draftSeasonStats,
  draftStandings,
  leagueDraftStandings,
  calderScale,
  calderBarWidth,
} from "./draft-comparison";

void test("draft labels use the event year while stats retain their season IDs", () => {
  const seasons = [2027, 2024].map((year) => ({
    year,
    id: String(year),
    name: String(year),
    complete: true,
    teamRating: null,
    calderRank: 1,
    calderRating: year - 2000,
    winner: true,
  }));
  const scheduled = {
    id: "2027",
    year: 2027,
    draftStartAt: "2026-10-03T23:00:00Z",
  };
  assert.equal(draftYear(scheduled), 2026);
  assert.equal(draftYear({ year: 2021, draftStartAt: "2021-01-10" }), 2021);
  assert.equal(draftYear({ year: 2027, draftStartAt: null }), 2026);
  const history = draftHistoryByYear(seasons, [scheduled]);
  assert.deepEqual(
    history.map((row) => [row.id, row.name]),
    [
      ["2027", "2026"],
      ["2024", "2023"],
    ],
  );
  const profile = careerDraftProfile(
    seasons.map((row) => ({
      seasonId: row.id,
      playerId: "p",
      round: "1",
      pick: "1",
      isSigning: false,
    })),
    [],
    history,
  );
  assert.deepEqual(profile.trend, [
    { year: 2023, calderRating: 24 },
    { year: 2026, calderRating: 27 },
  ]);
  assert.deepEqual(profile.repeat[0]?.years, [2023, 2026]);
  assert.equal(seasons[0]?.year, 2027);
});

void test("draft stats use only the selected regular season and its skater and goalie categories", () => {
  const skater = {
    playerId: "a",
    posGroup: "F",
    seasonId: "old",
    seasonType: "RS",
    G: "0",
    PM: "-4",
    P: "17",
    W: "0",
  } as const;
  const stats = draftSeasonStats(
    "old",
    ["G", "+/-", "PIM", "W", "GAA", "SV%"],
    [
      skater,
      { ...skater, seasonType: "PO", G: "2" },
      { ...skater, seasonId: "new", G: "8" },
      {
        ...skater,
        playerId: "b",
        posGroup: "G",
        W: "12",
        GAA: "2.5",
        SVP: "0.91",
      },
    ],
  );
  assert.deepEqual(
    stats.columns.map((column) => column.label),
    ["G", "+/-", "PIM", "W", "GAA", "SV%"],
  );
  assert.deepEqual(stats.byPlayer.get("a"), ["0", "-4", "—", "—", "—", "—"]);
  assert.deepEqual(stats.byPlayer.get("b"), [
    "—",
    "—",
    "—",
    "12",
    "2.50",
    "0.910",
  ]);
  assert.equal(stats.byPlayer.has("missing"), false);
  assert.deepEqual(
    draftSeasonStats("new", ["P"], []).columns.map((column) => column.field),
    ["P"],
  );
});

void test("draft finishes use ordinal labels including the teens", () => {
  assert.deepEqual([1, 2, 3, 7, 11, 12, 13, 21, null].map(draftFinish), [
    "1st",
    "2nd",
    "3rd",
    "7th",
    "11th",
    "12th",
    "13th",
    "21st",
    "—",
  ]);
});

void test("Calder bars use league records across years and ignore unrated seasons", () => {
  const scale = calderScale([
    { seasonId: "early", calderRating: 20 },
    { seasonId: "late", calderRating: 100 },
    { seasonId: "late", calderRating: null },
    { seasonId: "empty", calderRating: 0 },
  ]);
  assert.deepEqual(scale, { min: 20, max: 100 });
  assert.deepEqual(
    [20, 40, 100, null].map((value) => calderBarWidth(value, scale)),
    [0, 25, 100, null],
  );
  assert.equal(calderBarWidth(0, { min: -10, max: 30 }), 25);
  assert.equal(calderBarWidth(10, { min: 10, max: 10 }), 50);
  assert.equal(calderScale([]), null);
  assert.deepEqual(
    calderScale(
      [0, 10].map((calderRating) => ({ seasonId: "rated", calderRating })),
    ),
    { min: 0, max: 10 },
  );
});

void test("review prefers the current draft but history always excludes it", () => {
  const drafts = [{ id: "next" }, { id: "current" }, { id: "old" }];
  const initial = draftReviewOptions(drafts, "current", null);
  assert.equal(initial.reviewId, "current");
  assert.deepEqual(initial.pastDrafts, [drafts[0], drafts[2]]);
  const previous = draftReviewOptions(drafts, "current", "old");
  assert.equal(previous.reviewId, "old");
  assert.deepEqual(previous.pastDrafts, initial.pastDrafts);
  assert.equal(draftNeighbors(drafts, "old").newer?.id, "current");
  assert.deepEqual(
    draftReviewOptions(drafts, undefined, null).pastDrafts,
    drafts,
  );
  assert.equal(draftReviewOptions(drafts, "undrafted", null).reviewId, "next");
});

void test("season review opens the newest draft with a selection and skips empty, signing-only and future years", () => {
  const years = [2022, 2023, 2024, 2025, 2026].map((year) => ({
    year,
    id: String(year),
    calderRank: null,
  }));
  const picks = [
    { seasonId: "2022", playerId: "a", isSigning: false },
    { seasonId: "2023", playerId: "b", isSigning: true },
    { seasonId: "2025", playerId: "c", isSigning: false },
    { seasonId: "2025", playerId: "d", isSigning: false },
    { seasonId: "2026", playerId: null, isSigning: false },
  ];
  const results = draftedSeasons(years, picks);
  assert.deepEqual(
    results.map((row) => [row.year, row.pickCount]),
    [
      [2025, 2],
      [2022, 1],
    ],
  );
  assert.equal(draftNeighbors(results, "2025").older?.year, 2022);
  assert.deepEqual(draftedSeasons(years, []), []);
  assert.equal(years[0]?.year, 2022);
});

void test("career counts every selection, excluding signings and unfilled slots, in draft order", () => {
  const picks = [
    {
      seasonId: "old",
      playerId: "a",
      pick: "12",
      round: "4",
      isSigning: false,
    },
    { seasonId: "old", playerId: "b", pick: "3", round: "1", isSigning: false },
    { seasonId: "old", playerId: "c", pick: "1", round: "1", isSigning: true },
    { seasonId: "new", playerId: "a", pick: "8", round: "3", isSigning: false },
    {
      seasonId: "new",
      playerId: "missing",
      pick: "0",
      round: "1",
      isSigning: false,
    },
    {
      seasonId: "future",
      playerId: null,
      pick: "1",
      round: "1",
      isSigning: false,
    },
  ];
  const profile = careerDraftProfile(
    picks,
    [
      { id: "a", fullName: "Alex", posGroup: "F" },
      { id: "b", fullName: "Blair", posGroup: "G" },
    ],
    [],
  );
  assert.deepEqual(profile, {
    form: null,
    trend: [],
    averageRating: null,
    redrafts: 1,
    drafts: 2,
    total: 4,
    unique: 3,
    draftsWithRounds: 2,
    repeat: [{ id: "a", name: "Alex", drafts: 2, years: [null, null] }],
    positions: [
      {
        position: "F",
        allPicks: 50,
        firstRound: 0,
        firstThreeRounds: 34,
        middleRounds: 100,
      },
      {
        position: "G",
        allPicks: 25,
        firstRound: 50,
        firstThreeRounds: 33,
        middleRounds: 0,
      },
      {
        position: "Unknown",
        allPicks: 25,
        firstRound: 50,
        firstThreeRounds: 33,
        middleRounds: 0,
      },
    ],
  });
  assert.equal(picks[0]?.pick, "12");
});

void test("career averages completed Calder ratings and counts round three in both ranges", () => {
  const seasons = [1, 2, 3, 4, 5, 6].map((year) => ({
    year,
    id: String(year),
    name: String(year),
    complete: year !== 6,
    calderRating: [0, -10, 20, 30, 40, 110, 999][year]!,
    standings: [
      { teamId: year < 3 ? "old" : "new", rank: year < 3 ? 2 : 1 },
      { teamId: "other", rank: year <= 3 ? 1 : 2 },
    ],
  }));
  const picks = ["30", "8", "42", "15"].map((pick, index) => ({
    seasonId: "6",
    pick,
    round: ["2", "1", "3", "1"][index]!,
    playerId: String(index),
    isSigning: false,
  }));
  const players = picks.map(
    (pick, index) =>
      ({
        id: pick.playerId,
        fullName: pick.playerId,
        posGroup: index === 2 ? "G" : "F",
      }) as const,
  );
  const profile = careerDraftProfile(picks, players, seasons);
  assert.deepEqual(
    profile.trend.map((point) => point.calderRating),
    [-10, 20, 30, 40, 110],
  );
  assert.equal(profile.averageRating, 38);
  assert.deepEqual(profile.form, {
    recent: 60,
    earlier: 5,
    earlierCount: 2,
  });
  assert.equal(
    profile.positions.find((row) => row.position === "G")?.middleRounds,
    100,
  );
  assert.equal(
    profile.positions.find((row) => row.position === "G")?.firstThreeRounds,
    25,
  );
  assert.equal(seasons[0]?.year, 1);
});

void test("each position column distributes 100 percent across picks including multiple picks in one round", () => {
  const picks = [
    ["a", "1", "F"],
    ["a", "1", "F"],
    ["a", "1", "D"],
    ["a", "3", "G"],
    ["b", "7", "F"],
    ["b", "8", "D"],
  ].map(([seasonId, round, playerId], i) => ({
    seasonId: seasonId!,
    round: round!,
    playerId: playerId!,
    pick: String(i + 1),
    isSigning: false,
  }));
  const profile = careerDraftProfile(
    picks,
    (["F", "D", "G"] as const).map((id) => ({
      id,
      fullName: id,
      posGroup: id,
    })),
    [],
  );
  assert.equal(profile.draftsWithRounds, 2);
  assert.deepEqual(
    profile.positions.map((row) => [
      row.position,
      row.allPicks,
      row.firstRound,
      row.firstThreeRounds,
      row.middleRounds,
    ]),
    [
      ["F", 50, 67, 50, 50],
      ["D", 33, 33, 25, 0],
      ["G", 17, 0, 25, 50],
    ],
  );
});

void test("missing rounds preserve repeat selections without manufacturing round shares", () => {
  const seasons = [1, 2, 3, 4, 5, 6].map((year) => ({
    year,
    id: String(year),
    name: String(year),
    complete: true,
    calderRating: year === 1 ? 0 : null,
  }));
  const picks = seasons.flatMap(({ year, id }) =>
    (year === 6 ? ["G"] : year <= 2 ? ["F", "F", "F"] : ["D", "G", "F"]).map(
      (playerId, i) => ({
        seasonId: id,
        pick: String(i + 1),
        round: "",
        playerId,
        isSigning: false,
      }),
    ),
  );
  const profile = careerDraftProfile(
    picks,
    (["F", "G", "D"] as const).map((id) => ({
      id,
      fullName: id,
      posGroup: id,
    })),
    seasons,
  );
  assert.equal(profile.draftsWithRounds, 0);
  assert.ok(
    profile.positions.every(
      (row) => row.firstRound === null && row.firstThreeRounds === null,
    ),
  );
  assert.ok(profile.positions.every((row) => row.middleRounds === null));
  assert.deepEqual(profile.trend, [{ year: 1, calderRating: 0 }]);
  assert.equal(profile.averageRating, 0);
  assert.deepEqual(
    profile.repeat.find((player) => player.id === "F")?.years,
    [1, 2, 3, 4, 5],
  );
});

void test("season controls skip gaps and stop at the ends", () => {
  const years = [{ id: "2026" }, { id: "2024" }, { id: "2023" }];
  assert.deepEqual(draftNeighbors(years, "2024"), {
    older: years[2],
    newer: years[0],
  });
  assert.equal(draftNeighbors(years, "2026").newer, undefined);
  assert.equal(draftNeighbors(years, "2023").older, undefined);
  assert.deepEqual(draftNeighbors(years.slice(0, 1), "2026"), {
    older: undefined,
    newer: undefined,
  });
});

void test("weights finished drafts equally across league sizes, follows owners and shares ties", () => {
  const teams = ["a", "b", "c", "a2"].map((id) => ({
    id,
    ownerId: id[0]!,
    ownerFirstName: id[0]!,
    ownerLastName: null,
    name: null,
  }));
  const rows = draftStandings(
    [
      {
        complete: true,
        standings: [
          { teamId: "a", rank: 1 },
          { teamId: "b", rank: 2 },
          { teamId: "c", rank: 2 },
        ],
      },
      {
        complete: true,
        standings: [
          { teamId: "a2", rank: 2 },
          { teamId: "b", rank: 1 },
        ],
      },
      {
        complete: false,
        standings: [
          { teamId: "a2", rank: 1 },
          { teamId: "b", rank: 2 },
        ],
      },
      { complete: true, standings: [{ teamId: "c", rank: 1 }] },
      { complete: true },
    ],
    teams,
  );
  assert.deepEqual(
    rows.map(({ id, beaten, drafts }) => [id, beaten, drafts]),
    [
      ["b", 62.5, 2],
      ["a", 50, 2],
      ["c", 25, 1],
    ],
  );
  assert.deepEqual(
    draftStandings(
      Array.from({ length: 5 }, () => ({
        complete: true,
        standings: teams.slice(0, 3).map(({ id }) => ({ teamId: id, rank: 1 })),
      })),
      teams,
    ).map((row) => row.rank),
    [1, 1, 1],
  );
});

void test("short records stay provisional and sustained top-half results break equal raw averages", () => {
  const teams = ["steady", "swing", "short", "other", "bottom"].map((id) => ({
    id,
    ownerId: id,
    ownerFirstName: id,
    ownerLastName: null,
    name: null,
  }));
  const seasons = [1, 2, 3, 4, 5, 6].map((n) => ({
    complete: true,
    standings: [
      { teamId: "steady", rank: 2 },
      { teamId: "swing", rank: n % 2 ? 1 : 3 },
      { teamId: "other", rank: n % 2 ? 3 : 1 },
      { teamId: "bottom", rank: 4 },
    ],
  }));
  const short = {
    complete: true,
    standings: [
      { teamId: "short", rank: 1 },
      { teamId: "bottom", rank: 2 },
    ],
  };
  const rows = draftStandings([...seasons, short, short], teams);
  const steady = rows.find((row) => row.id === "steady")!;
  const swing = rows.find((row) => row.id === "swing")!;
  assert.equal(steady.beaten, swing.beaten);
  assert.ok(steady.score > swing.score);
  assert.equal(steady.rank, 1);
  assert.equal(steady.topHalf, 6);
  assert.equal(rows.at(-1)?.id, "short");
  assert.equal(rows.at(-1)?.score, 70);
  assert.equal(rows.at(-1)?.rank, null);
  const four = [short, short, short, short];
  assert.equal(draftStandings(four, teams)[0]?.rank, null);
  assert.equal(draftStandings([...four, short], teams)[0]?.rank, 1);
});

void test("league standings ignore empty ratings and preserve a real zero", () => {
  const teams = ["a", "b"].map((id) => ({
    id,
    ownerId: id,
    ownerFirstName: id,
    ownerLastName: null,
    name: null,
  }));
  const stats = ["old", "new", "empty"].flatMap((seasonId) =>
    teams.map(({ id }, i) => ({
      seasonId,
      gshlTeamId: id,
      calderRk: i + 1,
      calderRating: seasonId === "empty" ? 0 : 10 - 10 * i,
    })),
  );
  const rows = leagueDraftStandings(stats, teams);
  assert.deepEqual(
    rows.map((row) => [row.id, row.drafts, row.score]),
    [
      ["a", 2, 67],
      ["b", 2, 33],
    ],
  );
});

void test("Calder margins distinguish big wins while respecting each season's rating scale", () => {
  const teams = ["a", "b", "c", "d"].map((id) => ({
    id,
    ownerId: id,
    ownerFirstName: id,
    ownerLastName: null,
    name: null,
  }));
  const result = (ratings: number[]) =>
    leagueDraftStandings(
      teams.map(({ id }, i) => ({
        seasonId: "year",
        gshlTeamId: id,
        calderRk: i + 1,
        calderRating: ratings[i]!,
      })),
      teams,
    )[0]!;
  const close = result([61, 60, 59, 30]);
  const decisive = result([90, 60, 59, 58]);
  assert.equal(close.beaten, decisive.beaten);
  assert.ok(decisive.score > close.score);
  assert.equal(decisive.score, result([190, 130, 128, 126]).score);
  assert.equal(result([1, 1, 1, 1]).components.margin, 50);
  assert.equal(decisive.strong, 1);
  assert.equal(decisive.poor, 0);
});

void test("edge cases reject non-finite ratings, invalid ranks, and empty season stat requests", () => {
  assert.deepEqual(
    [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY].map(draftFinish),
    ["—", "—", "—", "—", "—"],
  );
  assert.equal(calderBarWidth(Number.NaN, { min: 0, max: 10 }), null);
  const totals = [
    { playerId: "a", posGroup: "F", seasonId: "s", seasonType: "RS", G: "3" },
  ] as const;
  assert.equal(draftSeasonStats(null, ["G"], totals).byPlayer.size, 0);
  assert.equal(draftSeasonStats("s", [], totals).byPlayer.size, 0);
  const profile = careerDraftProfile(
    [],
    [],
    [
      { id: "bad", year: 2023, complete: true, calderRating: Number.NaN },
      { id: "ok", year: 2024, complete: true, calderRating: 42 },
    ],
  );
  assert.deepEqual(profile.trend, [{ year: 2024, calderRating: 42 }]);
  assert.equal(profile.averageRating, 42);
  const teams = ["a", "b"].map((id) => ({
    id,
    ownerId: id,
    ownerFirstName: id,
    ownerLastName: null,
    name: null,
  }));
  assert.deepEqual(
    draftStandings(
      [0, 1.5, Number.NaN, Infinity].map((rank) => ({
        complete: true,
        standings: [
          { teamId: "a", rank },
          { teamId: "b", rank: 1 },
        ],
      })),
      teams,
    ),
    [],
  );
});

void test("career ranks use full precision and reject duplicate results", () => {
  const teams = ["a", "b", "c", "d"].map((id) => ({
    id,
    ownerId: id,
    ownerFirstName: id,
    ownerLastName: null,
    name: null,
  }));
  const seasons = Array.from({ length: 6 }, (_, i) => ({
    complete: true,
    standings: teams.map(({ id }, j) => ({
      teamId: id,
      rank: j < 2 ? ((i + j) % 2) + 1 : j + 1,
      rating:
        (j < 2 ? 80 - 10 * ((i + j) % 2) : 60 - 10 * j) + (j === 1 ? 0.01 : 0),
    })),
  }));
  const rows = draftStandings(seasons, teams);
  assert.equal(rows[0]!.score.toFixed(1), rows[1]!.score.toFixed(1));
  assert.deepEqual(
    rows.slice(0, 2).map((r) => [r.id, r.rank]),
    [
      ["b", 1],
      ["a", 2],
    ],
  );
  const standings = seasons[0]!.standings;
  assert.deepEqual(
    draftStandings(
      [{ complete: true, standings: [...standings, standings[0]!] }],
      teams,
    ),
    [],
  );
});

void test("career efficiency uses completed, covered drafts with three neutral priors", () => {
  const row = { id: "a", year: 2024, complete: true, calderRating: 70 };
  const career = careerDraftProfile(
    [],
    [],
    [
      { ...row, capitalEfficiency: 90 },
      { ...row, id: "b" },
      { ...row, id: "c", complete: false, capitalEfficiency: 10 },
    ],
  );
  assert.deepEqual(career.capitalAdjusted, { drafts: 1, rating: 60 });
});
