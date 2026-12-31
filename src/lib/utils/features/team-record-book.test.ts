import assert from "node:assert/strict";
import test from "node:test";

import type {
  FranchiseCareerRow,
  NHLTeam,
  Player,
  PlayerSplitStatLine,
  RecordBookAwardRow,
  RecordBookStatColumn,
  AwardsList as AwardsListType,
  SeasonType as SeasonTypeValue,
} from "@gshl-types";
import { AwardsList, PositionGroup, SeasonType } from "../domain/constants";
import {
  buildAllTimeFranchiseRoster,
  buildRecordBookPlayerRows,
  formatRecordBookStat,
  sortRecordBookPlayerRows,
  getOwnerTeamIds,
  recordBookAwardPlayerIds,
  getRecordBookVisibleAwards,
  getRecordBookAwardSeasonType,
  getRecordBookPriorityColumns,
  RECORD_BOOK_GOALIE_COLUMNS,
  RECORD_BOOK_SKATER_COLUMNS,
} from "./team-record-book";

void test("award totals only cover unique winners in the owner's seasons", () => {
  const award = {
    seasonId: "current",
    playerId: "winner",
    award: AwardsList.CROSBY,
  };
  assert.deepEqual(
    recordBookAwardPlayerIds(
      [award, award, { ...award, playerId: "other", seasonId: "older" }],
      [
        { id: "mine", seasonId: "current" },
        { id: "theirs", seasonId: "older" },
      ],
      new Set(["mine"]),
    ),
    ["winner"],
  );
  assert.deepEqual(recordBookAwardPlayerIds([award], [], new Set()), []);
});

void test("scopes record-book team history to the selected owner", () => {
  const ownerTeamIds = getOwnerTeamIds(
    [
      { id: "owner-a-team-1", ownerId: "owner-a" },
      { id: "owner-b-team-1", ownerId: "owner-b" },
      { id: "owner-a-team-2", ownerId: "owner-a" },
    ],
    { ownerId: "owner-a" },
  );

  assert.deepEqual([...ownerTeamIds], ["owner-a-team-1", "owner-a-team-2"]);
});

function seasonSplitRow(
  overrides: Partial<PlayerSplitStatLine> = {},
): PlayerSplitStatLine {
  return {
    id: "split-1",
    seasonId: "season-1",
    gshlTeamId: "owner-a-team-1",
    playerId: "player-1",
    nhlPos: [],
    posGroup: PositionGroup.F,
    nhlTeam: "TOR",
    seasonType: SeasonType.REGULAR_SEASON,
    days: "10",
    GP: "1",
    MG: "",
    IR: "",
    IRplus: "",
    GS: "",
    G: "0",
    A: "",
    P: "",
    PM: "",
    PIM: "",
    PPP: "",
    SOG: "",
    HIT: "",
    BLK: "",
    W: "",
    GA: "",
    GAA: "",
    SV: "",
    SA: "",
    SVP: "",
    SO: "",
    TOI: "",
    Rating: null,
    ADD: "",
    MS: "",
    BS: "",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function nhlTeam(id: string, abbr: string): NHLTeam {
  return {
    id,
    name: `${abbr} team`,
    abbr,
    logoUrl: `https://example.com/${abbr}.png`,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

function awardRow(
  award: AwardsListType,
  seasonType: SeasonTypeValue = SeasonType.REGULAR_SEASON,
): RecordBookAwardRow {
  return {
    id: `${award}-${seasonType}`,
    playerId: "player-1",
    playerName: "Player 1",
    nhlTeam: undefined,
    positions: "C",
    seasonId: "season-1",
    seasonYear: 2025,
    seasonType,
    award,
    awardLabel: String(award),
  };
}

void test("renders uncounted categories as dashes without hiding counted zeroes", () => {
  const { seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: [],
    nhlTeamsByAbbr: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits: [seasonSplitRow()],
    seasonsById: new Map([["season-1", 2025]]),
  });
  const row = seasonRows[0];
  if (!row) throw new Error("Expected a season record-book row");

  const goalsColumn = {
    key: "G",
    label: "G",
    title: "Goals",
  } satisfies RecordBookStatColumn;
  const assistsColumn = {
    key: "A",
    label: "A",
    title: "Assists",
  } satisfies RecordBookStatColumn;

  assert.equal(formatRecordBookStat(row, goalsColumn), "0");
  assert.equal(formatRecordBookStat(row, assistsColumn), "-");
});

void test("keeps every NHL team from a season stat row ahead of the live team", () => {
  const toronto = nhlTeam("toronto", "TOR");
  const montreal = nhlTeam("montreal", "MTL");
  const newJersey = nhlTeam("new-jersey", "NJD");
  const { seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: [],
    nhlTeamsByAbbr: new Map(
      [toronto, montreal, newJersey].map((team) => [team.abbr, team]),
    ),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map([
      [
        "player-1",
        {
          id: "player-1",
          firstName: "Gem",
          lastName: "Stone",
          fullName: "Gem Stone",
          nhlPos: [],
          posGroup: PositionGroup.F,
          nhlTeam: "NJD",
          isActive: true,
          isSignable: true,
          isResignable: null,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        },
      ],
    ]),
    seasonSplits: [seasonSplitRow({ nhlTeam: ["TOR", "MTL"] })],
    seasonsById: new Map([["season-1", 2025]]),
  });

  assert.deepEqual(
    seasonRows[0]?.nhlTeams.map((team) => team.abbr),
    ["TOR", "MTL"],
  );
});

void test("counts all-star and player trophies in the matching table season", () => {
  const { seasonRows } = buildRecordBookPlayerRows({
    awardRows: [
      awardRow(AwardsList.GRETZKY),
      awardRow(AwardsList.CROSBY),
      awardRow(AwardsList.FIRST_AS),
      awardRow(AwardsList.PLAYOFF_AS, SeasonType.PLAYOFFS),
      awardRow(AwardsList.CONN_SMYTHE, SeasonType.PLAYOFFS),
    ],
    careerSplits: [],
    nhlTeamsByAbbr: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits: [
      seasonSplitRow(),
      seasonSplitRow({ id: "split-playoffs", seasonType: SeasonType.PLAYOFFS }),
    ],
    seasonsById: new Map([["season-1", 2025]]),
  });

  const regularRow = seasonRows.find(
    (row) => row.seasonType === SeasonType.REGULAR_SEASON,
  );
  const playoffRow = seasonRows.find(
    (row) => row.seasonType === SeasonType.PLAYOFFS,
  );
  if (!regularRow || !playoffRow) {
    throw new Error("Expected regular-season and playoff record-book rows");
  }

  assert.equal(regularRow.awardCounts[AwardsList.GRETZKY], 1);
  assert.equal(regularRow.awardCounts[AwardsList.CROSBY], 1);
  assert.equal(regularRow.awardCounts[AwardsList.FIRST_AS], 1);
  assert.equal(regularRow.awardCounts[AwardsList.PLAYOFF_AS], undefined);
  assert.equal(playoffRow.awardCounts[AwardsList.PLAYOFF_AS], 1);
  assert.equal(playoffRow.awardCounts[AwardsList.CONN_SMYTHE], 1);
});

void test("credits Cups for playoff participation or strictly over two-thirds of roster days", () => {
  const seasonSplits = [
    seasonSplitRow({ playerId: "short-stay", days: "10" }),
    seasonSplitRow({ playerId: "exact-threshold", days: "60" }),
    seasonSplitRow({ playerId: "long-stay", days: "61", GP: "0" }),
    seasonSplitRow({ playerId: "combined-days", days: "55" }),
    seasonSplitRow({
      playerId: "combined-days",
      seasonType: SeasonType.PLAYOFFS,
      days: "6",
      GP: "0",
    }),
    seasonSplitRow({ playerId: "playoff-game", days: "1" }),
    seasonSplitRow({
      playerId: "playoff-game",
      seasonType: SeasonType.PLAYOFFS,
      days: "1",
      GP: "1",
    }),
    seasonSplitRow({ playerId: "other-team", days: "1" }),
    seasonSplitRow({
      playerId: "other-team",
      gshlTeamId: "other-team",
      seasonType: SeasonType.PLAYOFFS,
      days: "90",
      GP: "1",
    }),
    seasonSplitRow({
      playerId: "losers-tournament",
      seasonType: SeasonType.LOSERS_TOURNAMENT,
      days: "1",
      GP: "1",
    }),
    seasonSplitRow({
      playerId: "not-a-champion",
      seasonId: "season-2",
      days: "90",
    }),
  ];
  const { seasonRows, careerRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: seasonSplits,
    cupSeasonIds: new Set(["season-1"]),
    seasons: [
      { id: "season-1", startDate: "2025-01-01", endDate: "2025-03-31" },
    ],
    nhlTeamsByAbbr: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits,
    seasonsById: new Map([
      ["season-1", 2025],
      ["season-2", 2026],
    ]),
  });

  const eligible = new Set(["long-stay", "combined-days", "playoff-game"]);
  for (const row of [...seasonRows, ...careerRows]) {
    assert.equal(row.cupCount, eligible.has(row.playerId) ? 1 : 0, row.id);
  }
});

void test("counts each qualifying Cup once across career stages", () => {
  const seasonSplits = [
    seasonSplitRow({ days: "61" }),
    seasonSplitRow({ seasonId: "season-2", days: "1" }),
    seasonSplitRow({
      seasonId: "season-2",
      seasonType: SeasonType.PLAYOFFS,
      days: "2",
      GP: "2",
    }),
  ];
  const { careerRows, seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: seasonSplits,
    cupSeasonIds: new Set(["season-1", "season-2"]),
    seasons: [
      { id: "season-1", startDate: "2025-01-01", endDate: "2025-03-31" },
    ],
    nhlTeamsByAbbr: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits,
    seasonsById: new Map([
      ["season-1", 2025],
      ["season-2", 2026],
    ]),
  });

  assert.equal(careerRows.length, 2);
  for (const row of careerRows) assert.equal(row.cupCount, 2, row.id);
  for (const row of seasonRows) assert.equal(row.cupCount, 1, row.id);
});

void test("does not guess roster-day eligibility when season dates are unavailable", () => {
  for (const seasons of [
    [],
    [{ id: "season-1", startDate: "", endDate: "" }],
  ]) {
    const { seasonRows } = buildRecordBookPlayerRows({
      awardRows: [],
      careerSplits: [],
      cupSeasonIds: new Set(["season-1"]),
      seasons,
      nhlTeamsByAbbr: new Map(),
      ownerTeamIds: new Set(["owner-a-team-1"]),
      playersById: new Map(),
      seasonSplits: [seasonSplitRow({ days: "200" })],
      seasonsById: new Map([["season-1", 2025]]),
    });
    assert.equal(seasonRows[0]?.cupCount, 0);
  }
});

void test("assigns the Conn Smythe to playoff record-book rows", () => {
  assert.equal(
    getRecordBookAwardSeasonType(AwardsList.CONN_SMYTHE),
    SeasonType.PLAYOFFS,
  );
  assert.equal(
    getRecordBookAwardSeasonType(AwardsList.CROSBY),
    SeasonType.REGULAR_SEASON,
  );
});

void test("selects useful mobile summaries without dropping table columns", () => {
  assert.deepEqual(
    getRecordBookPriorityColumns("skater", RECORD_BOOK_SKATER_COLUMNS).map(
      (column) => column.key,
    ),
    ["GP", "G", "A", "P"],
  );
  assert.deepEqual(
    getRecordBookPriorityColumns("goalie", RECORD_BOOK_GOALIE_COLUMNS).map(
      (column) => column.key,
    ),
    ["GP", "W", "GAA", "SVP"],
  );
  assert.equal(RECORD_BOOK_SKATER_COLUMNS.length, 11);
  assert.equal(RECORD_BOOK_GOALIE_COLUMNS.length, 11);
});

function careerRow(
  playerId: string,
  posGroup: string,
  nhlPos: string[],
  stats: { P?: number; G?: number; A?: number; W?: number; SVP?: number } = {},
): FranchiseCareerRow {
  return {
    playerId,
    seasonType: SeasonType.REGULAR_SEASON,
    posGroup,
    nhlPos,
    nhlTeams: [],
    days: 0,
    GP: 40,
    GS: 0,
    G: stats.G ?? 0,
    A: stats.A ?? 0,
    P: stats.P ?? 0,
    PM: 0,
    PIM: 0,
    PPP: 0,
    SOG: 0,
    HIT: 0,
    BLK: 0,
    W: stats.W ?? 0,
    GA: 0,
    SV: 0,
    SA: 0,
    SO: 0,
    TOI: 0,
    GAA: null,
    SVP: stats.SVP ?? null,
  };
}

void test("builds a unique all-time lineup from the best positional splits", () => {
  const rows = [
    careerRow("center", "F", ["C"], { P: 100, G: 40, A: 60 }),
    careerRow("left-wing", "F", ["LW"], { P: 90, G: 35, A: 55 }),
    careerRow("right-wing", "F", ["RW"], { P: 80, G: 30, A: 50 }),
    careerRow("defense-one", "D", ["D"], { P: 75, G: 20, A: 55 }),
    careerRow("defense-two", "D", ["D"], { P: 70, G: 18, A: 52 }),
    careerRow("defense-three", "D", ["D"], { P: 60, G: 15, A: 45 }),
    careerRow("goalie-one", "G", ["G"], { W: 45, SVP: 0.92 }),
    careerRow("goalie-two", "G", ["G"], { W: 40, SVP: 0.95 }),
    {
      ...careerRow("center", "F", ["C"], { P: 999 }),
      seasonType: SeasonType.PLAYOFFS,
    },
  ];
  const playersById = new Map<string, Player>();
  const nhlTeamsByAbbr = new Map<string, NHLTeam>();

  const lineup = buildAllTimeFranchiseRoster(rows, playersById, nhlTeamsByAbbr);

  assert.deepEqual(
    lineup.map((entry) => [entry.slot, entry.playerId]),
    [
      ["C", "center"],
      ["LW", "left-wing"],
      ["RW", "right-wing"],
      ["D", "defense-one"],
      ["D", "defense-two"],
      ["G", "goalie-one"],
    ],
  );
  assert.equal(new Set(lineup.map((entry) => entry.playerId)).size, 6);
});

void test("record-book awards follow season type and player group", () => {
  assert.deepEqual(
    getRecordBookVisibleAwards("skater", SeasonType.REGULAR_SEASON),
    [
      AwardsList.FIRST_AS,
      AwardsList.SECOND_AS,
      AwardsList.CROSBY,
      AwardsList.LIDSTROM,
      AwardsList.GRETZKY,
      AwardsList.OVECHKIN,
    ],
  );
  assert.deepEqual(
    getRecordBookVisibleAwards("goalie", SeasonType.REGULAR_SEASON),
    [
      AwardsList.FIRST_AS,
      AwardsList.SECOND_AS,
      AwardsList.CROSBY,
      AwardsList.BRODEUR,
    ],
  );
  for (const group of ["skater", "goalie"] as const) {
    assert.deepEqual(getRecordBookVisibleAwards(group, SeasonType.PLAYOFFS), [
      AwardsList.CONN_SMYTHE,
    ]);
    assert.deepEqual(
      getRecordBookVisibleAwards(group, SeasonType.LOSERS_TOURNAMENT),
      [],
    );
  }
});

void test("player-history years preserve gaps and abbreviate consecutive runs", () => {
  const years = [2024, 2019, 2021, 2020, 2021, 2026];
  const { careerRows, seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: [seasonSplitRow()],
    nhlTeamsByAbbr: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits: years.map((year, index) =>
      seasonSplitRow({
        id: `split-${index}`,
        seasonId: `season-${year}`,
      }),
    ),
    seasonsById: new Map(years.map((year) => [`season-${year}`, year])),
  });
  assert.equal(careerRows[0]?.yearsLabel, "'19\u2013'21, '24, '26");
  assert.equal(careerRows[0]?.seasonCount, 5);
  assert.equal(seasonRows[0]?.yearsLabel, "'24");
});

void test("player history renders one logo per NHL team despite alias catalog IDs", () => {
  const catalog = [
    nhlTeam("nj-alias", "NJ"),
    nhlTeam("nj-canonical", "NJD"),
    nhlTeam("vegas-alias", "VEG"),
    nhlTeam("vegas-canonical", "VGK"),
    nhlTeam("toronto", "TOR"),
  ];
  const { careerRows, seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: [
      seasonSplitRow({ nhlTeam: ["NJ", "NJD", "VEG", "VGK", "TOR"] }),
    ],
    nhlTeamsByAbbr: new Map(catalog.map((team) => [team.abbr, team])),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    playersById: new Map(),
    seasonSplits: [
      seasonSplitRow({ nhlTeam: ["NJ", "NJD", "VEG", "VGK", "TOR"] }),
    ],
    seasonsById: new Map([["season-1", 2025]]),
  });
  for (const row of [careerRows[0], seasonRows[0]]) {
    assert.deepEqual(
      row?.nhlTeams.map((team) => team.id),
      ["nj-canonical", "vegas-canonical", "toronto"],
    );
  }
});

void test("history points use goals plus assists across seasons and stages", () => {
  const splits = [
    seasonSplitRow({ G: "10", A: "20", P: "", seasonId: "old" }),
    seasonSplitRow({ G: "5", A: "7", P: "0", seasonId: "new" }),
    seasonSplitRow({
      G: "2",
      A: "3",
      P: "999",
      seasonType: SeasonType.PLAYOFFS,
    }),
    seasonSplitRow({ playerId: "player-2", G: "15", A: "20", P: "35" }),
    seasonSplitRow({ gshlTeamId: "other-owner", G: "100", A: "100", P: "200" }),
  ];
  const before = structuredClone(splits);
  const { careerRows, seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: splits,
    seasonSplits: splits,
    nhlTeamsByAbbr: new Map(),
    playersById: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    seasonsById: new Map([
      ["old", 2019],
      ["new", 2021],
      ["season-1", 2025],
    ]),
  });
  const regular = careerRows.find(
    (row) =>
      row.playerId === "player-1" &&
      row.seasonType === SeasonType.REGULAR_SEASON,
  )!;
  const playoff = careerRows.find(
    (row) => row.seasonType === SeasonType.PLAYOFFS,
  )!;
  assert.equal(regular.P, 42);
  assert.equal(playoff.P, 5);
  assert.equal(seasonRows.find((row) => row.seasonId === "old")?.P, 30);
  assert.equal(seasonRows.find((row) => row.seasonId === "new")?.P, 12);
  const points = {
    key: "P",
    label: "P",
    title: "Points",
  } satisfies RecordBookStatColumn;
  assert.equal(formatRecordBookStat(regular, points), "42");
  assert.equal(
    sortRecordBookPlayerRows(
      careerRows.filter((row) => row.seasonType === SeasonType.REGULAR_SEASON),
      { key: "P", direction: "desc" },
    )[0]?.playerId,
    "player-1",
  );
  assert.deepEqual(splits, before);
});

void test("derived history points distinguish zero from unavailable goals and assists", () => {
  const splits = [
    seasonSplitRow({ playerId: "zero", G: "0", A: "0", P: "" }),
    seasonSplitRow({ playerId: "unavailable", G: "", A: "", P: "" }),
    seasonSplitRow({ playerId: "goals-only", G: "2", A: "", P: "" }),
  ];
  const { careerRows, seasonRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: splits,
    seasonSplits: splits,
    nhlTeamsByAbbr: new Map(),
    playersById: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    seasonsById: new Map(),
  });
  const points = {
    key: "P",
    label: "P",
    title: "Points",
  } satisfies RecordBookStatColumn;
  for (const rows of [careerRows, seasonRows]) {
    assert.equal(
      formatRecordBookStat(
        rows.find((row) => row.playerId === "zero")!,
        points,
      ),
      "0",
    );
    assert.equal(
      formatRecordBookStat(
        rows.find((row) => row.playerId === "unavailable")!,
        points,
      ),
      "-",
    );
    assert.equal(
      formatRecordBookStat(
        rows.find((row) => row.playerId === "goals-only")!,
        points,
      ),
      "2",
    );
  }
});

void test("award sorting ranks actual trophy counts, Cups and All-Stars with missing awards as zero", () => {
  const splits = [seasonSplitRow()];
  const { seasonRows, careerRows } = buildRecordBookPlayerRows({
    awardRows: [],
    careerSplits: splits,
    seasonSplits: splits,
    nhlTeamsByAbbr: new Map(),
    playersById: new Map(),
    ownerTeamIds: new Set(["owner-a-team-1"]),
    seasonsById: new Map(),
  });
  for (const row of [seasonRows[0]!, careerRows[0]!]) {
    const rows = [
      {
        ...row,
        playerName: "Z",
        cupCount: 1,
        awardCounts: { [AwardsList.CROSBY]: 2 },
      },
      {
        ...row,
        playerName: "B",
        cupCount: 3,
        awardCounts: { [AwardsList.FIRST_AS]: 1 },
      },
      {
        ...row,
        playerName: "A",
        cupCount: 0,
        awardCounts: { [AwardsList.CROSBY]: 2 },
      },
    ];
    const names = (
      key: AwardsListType | "cupCount",
      direction: "asc" | "desc" = "desc",
    ) =>
      sortRecordBookPlayerRows(rows, { key, direction }).map(
        (r) => r.playerName,
      );
    assert.deepEqual(names(AwardsList.CROSBY), ["A", "Z", "B"]);
    assert.deepEqual(names(AwardsList.CROSBY, "asc"), ["B", "A", "Z"]);
    assert.deepEqual(names(AwardsList.FIRST_AS), ["B", "A", "Z"]);
    assert.deepEqual(names("cupCount"), ["B", "Z", "A"]);
    assert.equal(rows[0]?.playerName, "Z");
  }
});
