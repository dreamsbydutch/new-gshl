import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerHistorySummary } from "@gshl-lib/types/player-history";
import {
  gshlHistoryRows,
  sumHistoryStats,
  seasonPlayerTransactions,
} from "./player-gshl-history";
const summary: PlayerHistorySummary = {
  totals: [],
  teams: [
    {
      id: "a1",
      seasonId: "s1",
      franchiseId: "a",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "a2",
      seasonId: "s2",
      franchiseId: "a",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "b2",
      seasonId: "s2",
      franchiseId: "b",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "draft",
      seasonId: "s2",
      franchiseId: "draft",
      name: "Draft only",
      logoUrl: null,
    },
  ],
  seasons: [
    { id: "s1", year: 2025, name: "2025-26" },
    { id: "s2", year: 2026, name: "2026-27" },
  ],
  splits: [
    {
      id: "1",
      seasonId: "s1",
      teamId: "a1",
      phase: "RS",
      stats: { days: 100, GP: 10, G: 0 },
    },
    { id: "2", seasonId: "s1", teamId: "a1", phase: "PO", stats: { days: 20 } },
    { id: "3", seasonId: "s2", teamId: "a2", phase: "RS", stats: { days: 50 } },
    {
      id: "lt",
      seasonId: "s2",
      teamId: "a2",
      phase: "LT",
      stats: { days: 12 },
    },
    {
      id: "4",
      seasonId: "s2",
      teamId: "b2",
      phase: "RS",
      stats: { days: 30, GP: 8 },
    },
  ],
  events: [],
  truncated: false,
};
void test("draft picks anchor the selected season's moves with the selecting team and pick", () => {
  const pick = {
    id: "draft:1",
    type: "draft" as const,
    seasonId: "s2",
    teamId: "draft",
    date: null,
    detail: "Drafted · round 3, pick 29",
  };
  const history = {
    teams: summary.teams,
    events: [
      pick,
      {
        ...pick,
        id: "draft:2",
        seasonId: "s1",
        detail: "Retained at draft · round 5, pick 61",
      },
    ],
  };
  const trade = {
    transactionId: "trade:1",
    kind: "trade" as const,
    date: "2026-01-10",
    timeShown: "1:00 pm",
    description: "Player traded",
  };
  assert.deepEqual(seasonPlayerTransactions("s2", [trade], history), [
    trade,
    {
      transactionId: "draft:1",
      kind: "draft",
      date: null,
      timeShown: "",
      description: "Draft only · Drafted · round 3, pick 29",
      teams: [summary.teams[3]],
    },
  ]);
  assert.equal(
    seasonPlayerTransactions("s1", [], history)[0]?.description,
    "Draft only · Retained at draft · round 5, pick 61",
  );
  const earlier = { ...trade, transactionId: "earlier", date: "2026-01-09" };
  assert.deepEqual(
    seasonPlayerTransactions("s2", [earlier, trade], {
      teams: history.teams,
      events: [{ ...pick, date: trade.date }],
    }).map((row) => row.transactionId),
    [trade.transactionId, pick.id, earlier.transactionId],
  );
});
void test("history phase rows are newest first, preserve team stints and fill missing seasons", () => {
  assert.deepEqual(
    gshlHistoryRows(summary, "RS").map((row) => row.teams.map((t) => t.id)),
    [["3", "4"], ["1"]],
  );
  const playoffs = gshlHistoryRows(summary, "PO");
  assert.equal(playoffs[0]?.season.id, "s2");
  assert.deepEqual(playoffs[0]?.stats, {});
  assert.equal(playoffs[1]?.teams[0]?.id, "2");
  assert.equal(gshlHistoryRows(summary, "LT").length, 2);
  assert.equal(summary.seasons[0]?.id, "s1");
});

void test("the last roster date orders archived teams newest first, with unknown dates last", () => {
  const splits = [
    summary.splits[2]!,
    { ...summary.splits[4]!, lastRosterDate: "2026-12-31" },
    {
      ...summary.splits[4]!,
      id: "5",
      teamId: "c2",
      lastRosterDate: "2027-01-02",
    },
  ];
  const rows = gshlHistoryRows({ ...summary, splits }, "RS");
  assert.deepEqual(
    rows[0]?.teams.map((t) => t.teamId),
    ["c2", "b2", "a2"],
  );
  assert.equal(splits[0]?.teamId, "a2");
});

void test("career totals count each season once and stay within the selected phase", () => {
  assert.deepEqual(sumHistoryStats(gshlHistoryRows(summary, "RS")), {
    days: 180,
    GP: 18,
    G: 0,
  });
  assert.deepEqual(sumHistoryStats(gshlHistoryRows(summary, "PO")), {
    days: 20,
  });
});

void test("current GP counts distinct appearances per team and phase without changing counted stats", () => {
  const day = {
    seasonId: "s2",
    weekId: "regular",
    gshlTeamId: "a2",
    date: "2026-11-01",
    GP: "1",
    GS: "1",
  };
  const rows = gshlHistoryRows(summary, "RS", {
    today: "2026-11-03",
    season: summary.seasons[1]!,
    weeks: [
      { id: "regular", weekType: "RS" },
      { id: "playoffs", weekType: "PO" },
    ],
    days: [
      day,
      day,
      { ...day, date: "2026-11-02", GS: "" },
      { ...day, date: "2026-11-03", GP: "0" },
      { ...day, weekId: "playoffs", date: "2027-04-01" },
      { ...day, gshlTeamId: "new-team" },
      { ...day, gshlTeamId: "b2" },
      { ...day, gshlTeamId: "b2", date: "2026-11-05" },
    ],
  });
  // Three teams share Nov 1. The season counts that date once.
  assert.equal(rows[0]?.stats.days, 79);
  const teams = rows.flatMap((r) => r.teams);
  assert.equal(teams[0]?.lastRosterDate, "2026-11-03");
  assert.equal(
    teams.find((r) => r.teamId === "b2")?.lastRosterDate,
    "2026-11-01",
  );
  assert.equal(teams.find((r) => r.teamId === "new-team")?.stats.days, 1);
  assert.deepEqual(teams.find((r) => r.id === "3")?.stats, {
    days: 50,
    GP: 2,
    GS: 1,
  });
  assert.equal(teams.find((r) => r.teamId === "b2")?.stats.GP, 8);
  assert.equal(teams.find((r) => r.teamId === "new-team")?.stats.GP, 1);
  assert.equal(teams.find((r) => r.id === "1")?.stats.GP, 10);
});

void test("season totals preserve published ratings and use weighted rates when totals are absent", () => {
  const history = {
    ...summary,
    splits: [
      {
        ...summary.splits[2]!,
        stats: { days: "50", SA: 10, SV: 8, GA: 2, TOI: 30, Rating: 50 },
      },
      {
        ...summary.splits[4]!,
        stats: { days: 30, SA: 30, SV: 29, GA: 1, TOI: 60, Rating: 80 },
      },
    ],
  };
  const stats = gshlHistoryRows(history, "RS")[0]!.stats;
  assert.equal(stats.days, 80);
  assert.equal(stats.SVP, 37 / 40);
  assert.equal(stats.GAA, 2);
  assert.equal(stats.Rating, undefined);
  const totals = [
    {
      id: "total",
      seasonId: "s2",
      phase: "RS",
      stats: { Rating: 73, days: 79 },
    },
  ];
  assert.deepEqual(gshlHistoryRows({ ...history, totals }, "RS")[0]?.stats, {
    ...stats,
    Rating: 73,
    days: 79,
  });
});
