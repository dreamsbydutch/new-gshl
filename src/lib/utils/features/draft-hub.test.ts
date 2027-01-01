import assert from "node:assert/strict";
import test from "node:test";
import type {
  DraftHubEligiblePlayerView,
  DraftHubPickView,
  DraftPick,
  Season,
} from "@gshl-types";
import {
  canSubmitDraftPick,
  findLatestCompletedLiveDraftPick,
  draftRankingFields,
  getDraftCompositeRanks,
  getDefaultDraftPlayerSortDirection,
  getDraftYear,
  getNextOwnerDraftPickNotice,
  resolveDraftClockState,
  resolveDraftHubSeason,
  serializeDraftHubPick,
  sortDraftEligiblePlayers,
} from "./draft-hub";

const start = "2026-09-01T23:00:00.000Z";

function pick(
  id: string,
  overall: number,
  playerId: string | null = null,
  fields: Partial<DraftPick> = {},
): DraftPick {
  return {
    id,
    seasonId: "season",
    gshlTeamId: `team-${id}`,
    round: "1",
    pick: String(overall),
    playerId,
    isTraded: false,
    isSigning: false,
    createdAt: new Date(start),
    updatedAt: new Date(start),
    ...fields,
  };
}

function season(
  id: string,
  startDate: string,
  endDate: string,
  draftStartAt: string | null,
): Season {
  return {
    id,
    year: Number(endDate.slice(0, 4)),
    name: id,
    categories: [],
    rosterSpots: [],
    startDate,
    endDate,
    isActive: false,
    usesLegacyTies: false,
    signingEndDate: startDate,
    draftStartAt,
    createdAt: new Date(startDate),
    updatedAt: new Date(startDate),
  };
}

function eligiblePlayer(
  id: string,
  fields: Partial<DraftHubEligiblePlayerView> = {},
): DraftHubEligiblePlayerView {
  return {
    id,
    firstName: id,
    lastName: "Player",
    fullName: `${id} Player`,
    nhlPos: ["C"],
    posGroup: "F",
    nhlTeam: "TOR",
    isActive: true,
    isSignable: true,
    isResignable: null,
    createdAt: new Date(start),
    updatedAt: new Date(start),
    nhlTeamLogoUrl: null,
    stats: null,
    ...fields,
  };
}

function pickView(
  id: string,
  overall: number,
  ownerId: string,
  fields: Partial<DraftPick> = {},
): DraftHubPickView {
  const draftPick = pick(id, overall, null, fields);
  return {
    pick: {
      ...draftPick,
      onClockStartedAt: null,
      onClockExpiresAt: null,
      onClockEndedAt: null,
      createdAt: draftPick.createdAt.getTime(),
      updatedAt: draftPick.updatedAt.getTime(),
    },
    team: {
      id: `team-${id}`,
      franchiseId: `franchise-${id}`,
      ownerId,
      name: `Team ${id}`,
      abbr: id.toUpperCase(),
      logoUrl: null,
    },
    originalTeam: null,
    player: null,
  };
}

void test("estimates the logged-in owner's next open draft pick", () => {
  const estimateBaseTime = Date.parse("2026-09-01T00:45:00.000Z");
  const picks = Array.from({ length: 13 }, (_, index) =>
    pickView(
      String(index + 1),
      index + 1,
      index === 12 ? "owner-me" : `owner-${index}`,
    ),
  );
  picks.splice(
    3,
    0,
    pickView("signing", 4, "owner-signing", { isSigning: true }),
  );

  const notice = getNextOwnerDraftPickNotice(
    picks,
    "owner-me",
    estimateBaseTime,
  );

  assert.equal(notice?.picksAway, 12);
  assert.equal(notice?.pick.pick.pick, "13");
  assert.equal(notice?.estimatedAt, estimateBaseTime + 12 * 82 * 1000);
  picks[0]!.team!.draftAuto = true;
  assert.equal(
    getNextOwnerDraftPickNotice(picks, "owner-me", estimateBaseTime)
      ?.estimatedAt,
    estimateBaseTime + 11 * 82 * 1000,
  );
});

void test("uses intuitive initial directions for every draft player column", () => {
  assert.equal(getDefaultDraftPlayerSortDirection("fullName"), "asc");
  assert.equal(getDefaultDraftPlayerSortDirection("draftRk"), "asc");
  assert.equal(getDefaultDraftPlayerSortDirection("yahooDraftRk"), "asc");
  assert.equal(getDefaultDraftPlayerSortDirection("dailyFaceoffRk"), "asc");
  assert.equal(getDefaultDraftPlayerSortDirection("overallRating"), "desc");
  assert.equal(getDefaultDraftPlayerSortDirection("GP"), "desc");
});

void test("weights projection rankings above the current-performance rank", () => {
  const players = [
    eligiblePlayer("current-performance", {
      overallRk: 1,
      yahooDraftRk: 100,
      dailyFaceoffRk: 100,
      nhlRk: 100,
    }),
    eligiblePlayer("projected", {
      overallRk: 100,
      yahooDraftRk: 1,
      dailyFaceoffRk: 1,
      nhlRk: 1,
    }),
  ];

  const ranks = getDraftCompositeRanks(players);
  assert.equal(ranks.get("projected"), 1);
  assert.equal(ranks.get("current-performance"), 2);
  assert.deepEqual(
    sortDraftEligiblePlayers(players, "draftRk", "asc").map(
      (player) => player.id,
    ),
    ["projected", "current-performance"],
  );
});

void test("sorts draft rankings numerically and always leaves empty ranks last", () => {
  const players = [
    eligiblePlayer("unranked"),
    eligiblePlayer("second", { yahooDraftRk: 2 }),
    eligiblePlayer("first", { yahooDraftRk: 1 }),
  ];

  assert.deepEqual(
    sortDraftEligiblePlayers(players, "yahooDraftRk", "asc").map(
      (player) => player.id,
    ),
    ["first", "second", "unranked"],
  );
  assert.deepEqual(
    sortDraftEligiblePlayers(players, "yahooDraftRk", "desc").map(
      (player) => player.id,
    ),
    ["second", "first", "unranked"],
  );
});

void test("sorts NHL statistic columns numerically with deterministic ties", () => {
  const players = [
    eligiblePlayer("missing"),
    eligiblePlayer("alpha", {
      fullName: "Alpha Player",
      overallRk: 2,
      stats: { GP: "40", P: "30" },
    }),
    eligiblePlayer("bravo", {
      fullName: "Bravo Player",
      overallRk: 1,
      stats: { GP: "40", P: "60" },
    }),
  ];

  assert.deepEqual(
    sortDraftEligiblePlayers(players, "GP", "desc").map((player) => player.id),
    ["bravo", "alpha", "missing"],
  );
  assert.deepEqual(
    sortDraftEligiblePlayers(players, "P", "desc").map((player) => player.id),
    ["bravo", "alpha", "missing"],
  );
});

void test("selects only the real current or upcoming draft season", () => {
  const previousSeason = season(
    "previous",
    "2025-10-01",
    "2026-06-01",
    "2025-09-15T23:00:00.000Z",
  );
  const upcomingSeason = season(
    "upcoming",
    "2026-10-01",
    "2027-06-01",
    "2026-09-15T23:00:00.000Z",
  );

  assert.equal(
    resolveDraftHubSeason(
      [previousSeason, upcomingSeason],
      new Date("2026-07-26T12:00:00.000Z"),
    )?.id,
    "upcoming",
  );
  assert.equal(
    resolveDraftHubSeason(
      [upcomingSeason],
      new Date("2026-11-01T12:00:00.000Z"),
    )?.id,
    "upcoming",
  );
});

void test("uses the draft start year instead of the season ending year", () => {
  const draftSeason = season(
    "2026-27",
    "2026-10-01",
    "2027-06-01",
    "2026-09-15T23:00:00.000Z",
  );

  assert.equal(getDraftYear(draftSeason), 2026);
});

void test("does not fall back to a previous season's completed draft", () => {
  const previousSeason = season(
    "previous",
    "2025-10-01",
    "2026-06-01",
    "2025-09-15T23:00:00.000Z",
  );

  assert.equal(
    resolveDraftHubSeason(
      [previousSeason],
      new Date("2026-07-26T12:00:00.000Z"),
    ),
    undefined,
  );
});

void test("serializes draft pick dates for Convex responses", () => {
  const serialized = serializeDraftHubPick(pick("1", 1));

  assert.equal(serialized.createdAt, Date.parse(start));
  assert.equal(serialized.updatedAt, Date.parse(start));
  assert.equal(typeof serialized.createdAt, "number");
  assert.equal(typeof serialized.updatedAt, "number");
});

void test("selects the first unfilled pick and skips completed picks", () => {
  const state = resolveDraftClockState(
    [pick("3", 3), pick("1", 1, "player-1"), pick("2", 2, "player-2")],
    start,
    new Date("2026-09-01T23:02:00.000Z"),
  );
  assert.equal(state.activePick?.id, "3");
  assert.equal(state.completedCount, 2);
  assert.deepEqual(
    state.recentPicks.map((draftPick) => draftPick.id),
    ["2", "1"],
  );
});

void test("can return the full live draft pick window for TV displays", () => {
  const state = resolveDraftClockState(
    Array.from({ length: 12 }, (_, index) =>
      pick(
        String(index + 1),
        index + 1,
        index < 6 ? `player-${index + 1}` : null,
      ),
    ),
    start,
    new Date("2026-09-01T23:02:00.000Z"),
    Number.POSITIVE_INFINITY,
  );

  assert.deepEqual(
    state.recentPicks.map((draftPick) => draftPick.id),
    ["6", "5", "4", "3", "2", "1"],
  );
  assert.deepEqual(
    state.upcomingPicks.map((draftPick) => draftPick.id),
    ["8", "9", "10", "11", "12"],
  );
});

void test("finds only the latest completed live selection for commissioner undo", () => {
  const latest = findLatestCompletedLiveDraftPick([
    pick("4", 4, "signing-player", { isSigning: true }),
    pick("2", 2, "player-2"),
    pick("1", 1, "player-1"),
    pick("3", 3),
  ]);

  assert.equal(latest?.id, "2");
});

void test("excludes signing slots from active, recent, and upcoming picks", () => {
  const state = resolveDraftClockState(
    [
      pick("1", 1, "signed-player", { isSigning: true }),
      pick("2", 2, "drafted-player"),
      pick("3", 3, null, { isSigning: true }),
      pick("4", 4),
      pick("5", 5),
    ],
    start,
    new Date("2026-09-01T23:02:00.000Z"),
  );

  assert.equal(state.activePick?.id, "4");
  assert.equal(state.completedCount, 1);
  assert.equal(state.remainingCount, 2);
  assert.deepEqual(
    state.recentPicks.map((draftPick) => draftPick.id),
    ["2"],
  );
  assert.deepEqual(
    state.upcomingPicks.map((draftPick) => draftPick.id),
    ["5"],
  );
});

void test("an unfilled signing slot does not prevent draft completion", () => {
  const state = resolveDraftClockState(
    [pick("1", 1, "drafted-player"), pick("2", 2, null, { isSigning: true })],
    start,
    new Date("2026-09-02T00:00:00.000Z"),
  );

  assert.equal(state.status, "complete");
  assert.equal(state.completedCount, 1);
  assert.equal(state.remainingCount, 0);
  assert.deepEqual(
    state.recentPicks.map((draftPick) => draftPick.id),
    ["1"],
  );
});

void test("uses the season start for the first clock and expires after four minutes", () => {
  const upcoming = resolveDraftClockState(
    [pick("1", 1)],
    start,
    new Date("2026-09-01T22:59:59.000Z"),
  );
  const live = resolveDraftClockState(
    [pick("1", 1)],
    start,
    new Date("2026-09-01T23:03:59.000Z"),
  );
  const expired = resolveDraftClockState(
    [pick("1", 1)],
    start,
    new Date("2026-09-01T23:04:00.000Z"),
  );
  assert.equal(upcoming.status, "upcoming");
  assert.deepEqual(upcoming.recentPicks, []);
  assert.equal(live.status, "on_clock");
  assert.equal(expired.status, "commissioner_required");
});

void test("hides completed picks until the configured draft has started", () => {
  const state = resolveDraftClockState(
    [pick("1", 1, "player-1"), pick("2", 2)],
    start,
    new Date("2026-09-01T22:30:00.000Z"),
  );

  assert.equal(state.status, "upcoming");
  assert.deepEqual(state.recentPicks, []);
});

for (const [round, minutes] of [
  [1, 4],
  [4, 4],
  [5, 3],
  [6, 3],
  [7, 2],
  [15, 2],
]) {
  void test(`round ${round} expires after ${minutes} minutes`, () => {
    const expiresAt = Date.parse(start) + minutes! * 60000;
    const picks = [pick("active", 1, null, { round: String(round) })];
    assert.equal(
      resolveDraftClockState(picks, start, new Date(expiresAt - 1)).status,
      "on_clock",
    );
    assert.equal(
      resolveDraftClockState(picks, start, new Date(expiresAt)).status,
      "commissioner_required",
    );
    assert.equal(
      resolveDraftClockState(picks, start, new Date(expiresAt)).clockExpiresAt,
      expiresAt,
    );
  });
}

void test("an already running turn preserves its stored expiry", () => {
  const expiry = Date.parse(start) + 4 * 60000;
  const result = resolveDraftClockState(
    [
      pick("active", 1, null, {
        round: "7",
        onClockStartedAt: start,
        onClockExpiresAt: new Date(expiry).toISOString(),
      }),
    ],
    start,
    new Date(Date.parse(start) + 3 * 60000),
  );
  assert.equal(result.status, "on_clock");
  assert.equal(result.clockExpiresAt, expiry);
});

void test("returns only the next five open picks", () => {
  const state = resolveDraftClockState(
    Array.from({ length: 8 }, (_, index) => pick(String(index + 1), index + 1)),
    start,
    new Date("2026-09-01T23:01:00.000Z"),
  );
  assert.deepEqual(
    state.upcomingPicks.map((draftPick) => draftPick.id),
    ["2", "3", "4", "5", "6"],
  );
});

void test("falls back to the latest completed timestamp for legacy picks", () => {
  const state = resolveDraftClockState(
    [
      pick("1", 1, "player-1", {
        updatedAt: new Date("2026-09-01T23:01:00.000Z"),
      }),
      pick("2", 2),
    ],
    start,
    new Date("2026-09-01T23:02:00.000Z"),
  );
  assert.equal(state.clockStartedAt, Date.parse("2026-09-01T23:01:00.000Z"));
  assert.equal(state.clockExpiresAt, Date.parse("2026-09-01T23:05:00.000Z"));
});

void test("marks the draft complete when every pick has a player", () => {
  const state = resolveDraftClockState(
    [pick("1", 1, "player-1"), pick("2", 2, "player-2")],
    start,
    new Date("2026-09-02T00:00:00.000Z"),
  );
  assert.equal(state.status, "complete");
  assert.equal(state.remainingCount, 0);
});

void test("allows only the active owner before expiry and commissioner after expiry", () => {
  assert.equal(
    canSubmitDraftPick({
      role: "owner",
      userOwnerId: "owner-1",
      activeTeamOwnerId: "owner-1",
      status: "on_clock",
    }),
    true,
  );
  assert.equal(
    canSubmitDraftPick({
      role: "owner",
      userOwnerId: "owner-1",
      activeTeamOwnerId: "owner-1",
      status: "commissioner_required",
    }),
    false,
  );
  assert.equal(
    canSubmitDraftPick({
      role: "owner",
      userOwnerId: "owner-2",
      activeTeamOwnerId: "owner-1",
      status: "on_clock",
    }),
    false,
  );
  assert.equal(
    canSubmitDraftPick({
      role: "viewer",
      userOwnerId: null,
      activeTeamOwnerId: "owner-1",
      status: "on_clock",
    }),
    false,
  );
  assert.equal(
    canSubmitDraftPick({
      role: "commissioner",
      status: "commissioner_required",
    }),
    true,
  );
});

void test("unnumbered trade picks do not start the draft clock", () => {
  const state = resolveDraftClockState(
    [pick("issued", 0)],
    start,
    new Date("2026-09-02T01:00:00Z"),
  );
  assert.equal(state.status, "unavailable");
  assert.equal(state.activePick, null);
});

void test("missing ranks are last on composite ties across live and frozen inputs", () => {
  assert.deepEqual(
    draftRankingFields({
      overallRk: null,
      yahooDraftRk: "",
      dailyFaceoffRk: "5",
      nhlRk: Infinity,
    }),
    { overallRk: null, yahooDraftRk: null, dailyFaceoffRk: 5, nhlRk: null },
  );
  // A missing overall rank costs 15%, equal to one rank on a two-player Yahoo list.
  const players = [
    eligiblePlayer("A", { overallRk: 0, yahooDraftRk: 1 }),
    eligiblePlayer("B", { overallRk: NaN, yahooDraftRk: 1 }),
    eligiblePlayer("Z", { overallRk: 1, yahooDraftRk: 2 }),
  ];
  const ranks = getDraftCompositeRanks(players);
  assert.equal(ranks.get("Z"), 1);
  assert.deepEqual(
    getDraftCompositeRanks(
      players.map((p) => ({ ...p, ...draftRankingFields(p) })),
    ),
    ranks,
  );
  assert.equal(
    sortDraftEligiblePlayers(
      players.map((p) => ({ ...p, currentRk: p.id === "B" ? 1 : 2 })),
      "currentRk",
      "asc",
    )[0]?.id,
    "B",
  );
});
