import assert from "node:assert/strict";
import test from "node:test";
import { summary, activity, transactions } from "./playerHistory";
import type {
  PlayerHistorySummary,
  PlayerHistoryActivity,
} from "../src/lib/types/player-history";

type Row = Record<string, unknown> & { _id: string };
function database(tables: Record<string, Row[]>) {
  const reads: {
    table: string;
    index: string | null;
    equalities: Record<string, unknown>;
    limit: number;
  }[] = [];
  const gets: string[] = [];
  return {
    reads,
    gets,
    db: {
      async get(id: string) {
        gets.push(id);
        return (
          Object.values(tables)
            .flat()
            .find((row) => row._id === id) ?? null
        );
      },
      query(table: string) {
        assert.ok(table in tables, `Unexpected collection read: ${table}`);
        let index: string | null = null;
        const equalities: Record<string, unknown> = {};
        const range = {
          eq(field: string, value: unknown) {
            equalities[field] = value;
            return range;
          },
        };
        const builder = {
          withIndex(name: string, apply: (r: typeof range) => unknown) {
            index = name;
            apply(range);
            return builder;
          },
          order() {
            return builder;
          },
          async take(limit: number) {
            assert.ok(index, "Unindexed history read");
            assert.ok(limit <= 801, "Unbounded history read");
            reads.push({ table, index, equalities: { ...equalities }, limit });
            return tables[table]!.filter((row) =>
              Object.entries(equalities).every(
                ([key, value]) => row[key] === value,
              ),
            ).slice(0, limit);
          },
          async first() {
            return (await builder.take(1))[0] ?? null;
          },
        };
        return builder;
      },
    },
  };
}
function invoke<T>(fn: unknown, ctx: unknown, args: unknown): Promise<T> {
  return (
    fn as { _handler: (ctx: unknown, args: unknown) => Promise<T> }
  )._handler(ctx, args);
}

void test("transaction pages retain the cursor past nonmatches and group every asset of a trade", async () => {
  const move = {
    kind: "trade",
    transactionId: "42-00017",
    date: "2025-11-01",
    timeShown: "1:02 pm",
    description: "Team A received Smith; Team B received Jones and Round 2",
  };
  const ctx = {
    db: {
      async get(id: string) {
        return id.startsWith("team")
          ? { seasonId: "season", franchiseId: "f" + id }
          : { logoUrl: "/" + id + ".png" };
      },
      query(table: string) {
        assert.equal(table, "yahooTransactions");
        return {
          withIndex(index: string, range: (q: unknown) => void) {
            assert.equal(index, "by_seasonId_date");
            range({
              eq(field: string, value: string) {
                assert.equal(field, "seasonId");
                assert.equal(value, "season");
              },
            });
            return {
              order: () => ({
                paginate: ({ cursor }: { cursor: string | null }) =>
                  cursor
                    ? {
                        page: [
                          {
                            ...move,
                            assets: [
                              {
                                playerId: "other",
                                teamId: "teamB",
                                teamName: "B",
                              },
                              {
                                playerId: "target",
                                teamId: "teamA",
                                teamName: "A",
                              },
                              { teamId: "teamB", teamName: "B" },
                            ],
                          },
                        ],
                        isDone: true,
                      }
                    : {
                        page: [{ ...move, assets: [{ playerId: "other" }] }],
                        isDone: false,
                        continueCursor: "next",
                      },
              }),
            };
          },
        };
      },
    },
  };
  const args = { playerId: "target", seasonId: "season", cursor: null };
  assert.deepEqual(await invoke(transactions, ctx, args), {
    moves: [],
    cursor: "next",
  });
  assert.deepEqual(
    await invoke(transactions, ctx, { ...args, cursor: "next" }),
    {
      moves: [
        {
          ...move,
          teams: [
            { id: "teamB", name: "B", logoUrl: "/fteamB.png" },
            { id: "teamA", name: "A", logoUrl: "/fteamA.png" },
          ],
        },
      ],
      cursor: null,
    },
  );
});

void test("a transferred contract is never attributed to the acquiring owner as its original signing team", async () => {
  const fixture = database({
    playerTotalStatLines: [],
    playerSplitStatLines: [
      {
        _id: "split",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t2",
        seasonType: "RS",
      },
    ],
    draftPicks: [
      {
        _id: "pick",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t1",
        round: 1,
        pick: 1,
      },
    ],
    contracts: [
      {
        _id: "contract",
        playerId: "p1",
        seasonId: "s1",
        ownerId: "owner2",
        signingDate: Date.UTC(2026, 8, 20),
        signingStatus: "Drafted",
        contractLength: 2,
      },
    ],
    seasons: [{ _id: "s1", year: 2026, name: "2026-27" }],
    teams: [
      { _id: "t1", seasonId: "s1", franchiseId: "f1" },
      { _id: "t2", seasonId: "s1", franchiseId: "f2" },
    ],
    franchises: [
      { _id: "f1", name: "Draft team", ownerId: "owner1" },
      { _id: "f2", name: "Acquiring team", ownerId: "owner2" },
    ],
  });
  const result = await invoke<PlayerHistorySummary>(
    summary,
    { db: fixture.db },
    { playerId: "p1" },
  );
  assert.equal(
    result.events.find((event) => event.type === "signing")?.teamId,
    null,
  );
  assert.deepEqual(
    result.splits.map((row) => row.teamId),
    ["t2"],
  );
  assert.equal(
    result.teams.length,
    2,
    "Draft identity remains available for transaction logos",
  );
  assert.equal(
    result.teams.find((team) => team.id === "t2")?.franchiseId,
    "f2",
  );
  assert.equal(
    fixture.reads.length,
    4,
    "Franchise identity reuses existing summary reads",
  );
});

void test("trade events retain both recorded team logos without reading extra team documents", async () => {
  const fixture = database({
    playerDayStatLines: [],
    weeks: [],
    trades: [
      {
        _id: "trade",
        seasonId: "s1",
        effectiveDate: "2026-11-01",
        teamAId: "t1",
        teamBId: "t2",
        teamAName: "From",
        teamBName: "To",
        teamALogoUrl: "https://example.com/from.png",
        teamBLogoUrl: "https://example.com/to.png",
        players: [{ playerId: "p1", fromTeamId: "t1", toTeamId: "t2" }],
      },
    ],
  });
  const result = await invoke<PlayerHistoryActivity>(
    activity,
    { db: fixture.db },
    { playerId: "p1", seasonId: "s1" },
  );
  assert.deepEqual(
    result.events.map((e) => [e.fromTeamLogoUrl, e.teamLogoUrl]),
    [["https://example.com/from.png", "https://example.com/to.png"]],
  );
  assert.equal(fixture.gets.length, 0);
});
void test("career summary reads player aggregates and referenced identities without daily or league-wide scans", async () => {
  const fixture = database({
    playerTotalStatLines: [
      {
        _id: "total",
        playerId: "p1",
        seasonId: "s1",
        seasonType: "RS",
        days: 25,
      },
    ],
    playerSplitStatLines: [
      {
        _id: "split",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t1",
        seasonType: "RS",
        days: 25,
        lastRosterDate: "2026-11-02",
        GP: 12,
        G: 3,
      },
      { _id: "other", playerId: "p2" },
    ],
    draftPicks: [
      {
        _id: "pick",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t1",
        round: 2,
        pick: 15,
      },
    ],
    contracts: [],
    seasons: [{ _id: "s1", name: "2026–27", year: 2026 }],
    teams: [{ _id: "t1", seasonId: "s1", franchiseId: "f1" }],
    franchises: [
      { _id: "f1", name: "Gems", logoUrl: "https://example.com/gems.png" },
    ],
  });
  const result = await invoke<PlayerHistorySummary>(
    summary,
    { db: fixture.db },
    { playerId: "p1" },
  );
  assert.equal(result.totals[0]?.stats.days, 25);
  assert.equal(result.splits.length, 1);
  assert.equal(result.splits[0]?.stats.days, 25);
  assert.equal(result.splits[0]?.lastRosterDate, "2026-11-02");
  assert.equal(result.teams[0]?.logoUrl, "https://example.com/gems.png");
  assert.equal(result.events[0]?.type, "draft");
  assert.deepEqual(
    fixture.reads.map((r) => [r.table, r.index, r.equalities]),
    [
      ["playerSplitStatLines", "by_playerId", { playerId: "p1" }],
      ["playerTotalStatLines", "by_playerId", { playerId: "p1" }],
      ["draftPicks", "by_playerId", { playerId: "p1" }],
      ["contracts", "by_playerId", { playerId: "p1" }],
    ],
  );
  assert.deepEqual(fixture.gets.sort(), ["f1", "s1", "t1"]);
});
void test("season activity verifies inferred departures with a point lookup and bounds every read", async () => {
  const fixture = database({
    playerDayStatLines: [
      {
        _id: "d1",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t1",
        date: "2026-10-01",
        ADD: 1,
      },
      {
        _id: "d2",
        playerId: "p1",
        seasonId: "s1",
        gshlTeamId: "t1",
        date: "2026-10-03",
        ADD: 1,
      },
    ],
    weeks: [
      {
        _id: "w1",
        seasonId: "s1",
        startDate: Date.UTC(2026, 9, 1),
        endDate: Date.UTC(2026, 9, 7),
      },
    ],
    trades: [],
    teamDayStatLines: [
      {
        _id: "td",
        seasonId: "s1",
        gshlTeamId: "t1",
        weekId: "w1",
        date: "2026-10-02",
      },
    ],
  });
  const result = await invoke<PlayerHistoryActivity>(
    activity,
    { db: fixture.db },
    { playerId: "p1", seasonId: "s1" },
  );
  assert.equal(result.events.filter((e) => e.type === "add").length, 2);
  assert.deepEqual(
    result.events
      .filter((e) => e.type === "drop")
      .map((e) => [e.date, e.inferred]),
    [["2026-10-02", true]],
  );
  assert.equal(result.rosterDays, 2);
  assert.equal(result.truncated, false);
  assert.ok(fixture.reads.every((r) => r.equalities.seasonId === "s1"));
  assert.ok(
    fixture.reads
      .filter((r) => r.table === "teamDayStatLines")
      .every(
        (r) =>
          r.limit === 1 &&
          r.equalities.gshlTeamId === "t1" &&
          r.equalities.weekId === "w1",
      ),
  );
});
