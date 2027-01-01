import { RATING_PROJECTION_REVISION } from "../src/lib/utils/domain/rating-versions";
import assert from "node:assert/strict";
import test from "node:test";
import { getFunctionName } from "convex/server";
import {
  beginSnapshot,
  hydrate,
  leaderboard,
  rank,
  scan,
  storeSnapshot,
} from "./performances";
import { invalidatePerformanceSnapshot } from "./lib/performanceSnapshots";
import { mutationFixture } from "../tools/testing/convexMutationFixture";
import {
  gshlPerformanceRating,
  MARKET_RATING_VERSION,
} from "../src/lib/utils/domain/gshl-performance-rating";
import type {
  PerformanceFilters,
  PerformanceKind,
  PerformanceResult,
  PerformanceRow,
} from "../src/lib/types/performances";

const filters: PerformanceFilters = {
  kind: "playerDay",
  seasonIds: ["season"],
  stat: "G",
  direction: "desc",
  position: "all",
  seasonType: "",
  startDate: "2026-01-01",
  endDate: "2026-01-31",
};
type RankResult = {
  rows: PerformanceRow[];
  highlightsOnly: boolean;
  missing: string[];
};
const readRank = (
  rank as unknown as {
    _handler: (ctx: unknown, args: unknown) => Promise<RankResult>;
  }
)._handler;
const readLeaderboard = (
  leaderboard as unknown as {
    _handler: (ctx: unknown, args: unknown) => Promise<PerformanceResult>;
  }
)._handler;
const hydrateLeaders = (
  hydrate as unknown as {
    _handler: (
      ctx: unknown,
      args: { kind: PerformanceKind; rows: PerformanceRow[] },
    ) => Promise<PerformanceRow[]>;
  }
)._handler;

void test("owner hydration reuses owner/team lookups and retains team names as context", async () => {
  const reads: string[] = [];
  const rows: PerformanceRow[] = Array.from({ length: 100 }, (_, index) => ({
    id: `career:${index}`,
    season: "Career",
    period: "Career",
    playerId: null,
    teamIds: ["old-team", "new-team"],
    weekId: null,
    position: "",
    name: "",
    team: "",
    stats: { P: 100 },
  }));
  const result = await hydrateLeaders(
    {
      auth: { getUserIdentity: () => Promise.resolve({ subject: "user" }) },
      db: {
        normalizeId: () => null,
        get: (id: string) => {
          reads.push(id);
          return Promise.resolve(
            id === "user"
              ? { status: "active" }
              : id === "franchise"
                ? { name: "Current franchise name", ownerId: "owner" }
                : id === "owner"
                  ? { firstName: "Alex", lastName: "Smith", nickName: "Ace" }
                  : { franchiseId: "franchise" },
          );
        },
      },
    },
    { kind: "teamCareer", rows },
  );
  assert.deepEqual(reads.sort(), [
    "franchise",
    "new-team",
    "old-team",
    "owner",
    "user",
  ]);
  assert.ok(result.every((row) => row.name === "Current franchise name"));
  assert.ok(
    result.every((row) => row.ownerName === "Ace" && row.ownerId === "owner"),
  );
});

void test("unsupported daily game thresholds fail instead of silently changing indexed winners", async () => {
  await assert.rejects(
    readRank(fixture().ctx, {
      filters: { ...filters, minimumGames: 2 },
    }),
    /Minimum games applies/,
  );
});

function fixture(status?: string, signedIn = true, ready = true, count = 1) {
  const calls: unknown[] = [];
  const range = {
    eq: (field: string, value: unknown) => {
      calls.push(["eq", field, value]);
      return range;
    },
    gte: (field: string, value: unknown) => {
      calls.push(["gte", field, value]);
      return range;
    },
    lte: (field: string, value: unknown) => {
      calls.push(["lte", field, value]);
      return range;
    },
  };
  const ctx = {
    auth: {
      getUserIdentity: () =>
        Promise.resolve(signedIn ? { subject: "user" } : null),
    },
    db: {
      get: () =>
        Promise.resolve({
          status: "active",
          name: "2026",
          franchiseId: "franchise",
          ownerId: "owner",
        }),
      normalizeId: (_table: string, id: string) => id,
      query: (table: string) => {
        calls.push(table);
        return {
          withIndex: (
            index: string,
            build: (query: typeof range) => unknown,
          ) => {
            calls.push(index);
            build(range);
            const query = {
              collect: () => Promise.resolve([{ _id: "week", weekType: "RS" }]),
              unique: () =>
                Promise.resolve(
                  table === "playerDayPerformanceCoverage"
                    ? { ready, projectionRevision: RATING_PROJECTION_REVISION }
                    : status
                      ? { status }
                      : null,
                ),
              order: (direction: string) => {
                calls.push(["order", direction]);
                return query;
              },
              take: (limit: number) => {
                calls.push(["take", limit]);
                return Promise.resolve(
                  Array.from({ length: Math.min(limit, count) }, (_, i) => ({
                    sourceId: `line-${i}`,
                    position: "skater",
                    date: "2026-01-15",
                    scores: { G: 10, Rating: 80 },
                    impact: -i,
                  })),
                );
              },
              paginate: (options: unknown) => {
                calls.push(options);
                return Promise.resolve({
                  page: [
                    {
                      _id: "line",
                      playerId: "player",
                      gshlTeamId: "team",
                      weekId: "week",
                      date: "2026-01-15",
                      GP: "1",
                      G: "10",
                      posGroup: "F",
                    },
                  ],
                  continueCursor: "next",
                  isDone: true,
                });
              },
            };
            return query;
          },
        };
      },
    },
  };
  return { ctx, calls };
}

void test("player days never fall back to paginating the source table", async () => {
  const { ctx, calls } = fixture();
  await readRank(ctx, { filters });
  assert.equal(
    calls.includes("playerDayStatLines"),
    false,
    "Leaderboard requests must use numeric score indexes, not scan player days",
  );
});

void test("daily query applies season and inclusive date bounds to an index and limits each read", async () => {
  const { ctx, calls } = fixture();
  const result = await readRank(ctx, { filters });
  assert.ok(calls.includes("playerDayPerformanceIndex"));
  assert.ok(calls.includes("by_source_seasonId_date"));
  assert.ok(
    calls.some(
      (call) =>
        JSON.stringify(call) === JSON.stringify(["eq", "seasonId", "season"]),
    ),
  );
  assert.ok(
    calls.some(
      (call) =>
        JSON.stringify(call) ===
        JSON.stringify(["gte", "date", filters.startDate]),
    ),
  );
  assert.ok(
    calls.some(
      (call) =>
        JSON.stringify(call) ===
        JSON.stringify(["lte", "date", filters.endDate]),
    ),
  );
  assert.ok(
    calls.some(
      (call) => JSON.stringify(call) === JSON.stringify(["take", 1001]),
    ),
  );
  assert.equal(result.rows[0]?.stats.G, 10);
  assert.equal(result.highlightsOnly, false);
});

void test("archived days use retained highlights and signal partial historical coverage", async () => {
  const { ctx, calls } = fixture("archived");
  const result = await readRank(ctx, { filters });
  assert.ok(
    calls.some(
      (call) =>
        JSON.stringify(call) ===
        JSON.stringify(["eq", "source", "playerDayHighlights"]),
    ),
  );
  assert.equal(result.highlightsOnly, true);
});

void test("whole-season player days read only 100 indexed candidates per position even for a large source", async () => {
  const { ctx, calls } = fixture(undefined, true, true, 100000);
  const result = await readRank(ctx, {
    filters: { ...filters, startDate: "", endDate: "" },
  });
  const takes = calls.filter(
    (call) => Array.isArray(call) && call[0] === "take",
  );
  assert.deepEqual(takes, [
    ["take", 100],
    ["take", 100],
  ]);
  assert.ok(calls.includes("by_source_seasonId_position_scores_G_sourceId"));
  assert.equal(result.rows.length, 100);
});

void test("unprepared indexes and over-budget date ranges fail without a source scan or partial leaderboard", async () => {
  const missing = fixture(undefined, true, false);
  await assert.rejects(readRank(missing.ctx, { filters }), /not ready/);
  assert.ok(!missing.calls.includes("playerDayStatLines"));
  const overBudget = fixture(undefined, true, true, 100000);
  await assert.rejects(
    readRank(overBudget.ctx, { filters }),
    /Shorten the date range/,
  );
  assert.ok(!overBudget.calls.includes("playerDayStatLines"));
});

void test("unauthenticated and invalid date requests cannot scan stats", async () => {
  const signedOut = fixture(undefined, false);
  await assert.rejects(readRank(signedOut.ctx, { filters }), /Unauthenticated/);
  assert.deepEqual(signedOut.calls, []);
  const invalid = fixture();
  await assert.rejects(
    readRank(invalid.ctx, {
      filters: { ...filters, startDate: "2026-02-30" },
    }),
    /Invalid date/,
  );
  assert.deepEqual(invalid.calls, []);
  await assert.rejects(
    readRank(fixture("deleting").ctx, { filters }),
    /archive is being updated/,
  );
});

void test("empty season selection is rejected before reading data", async () => {
  await assert.rejects(
    readLeaderboard({}, { filters: { ...filters, seasonIds: [] } }),
    /Select between 1 and 100 seasons/,
  );
});

type Row = Record<string, unknown>;

/** Runs the real queries and mutations against an in-memory database. */
function league() {
  const base = mutationFixture();
  const calls: string[] = [];
  const functions = { rank, hydrate, scan, beginSnapshot, storeSnapshot };
  let onScan: (() => Promise<void>) | undefined;
  const run = async (reference: unknown, args: unknown) => {
    const name = getFunctionName(reference as never).split(":")[1]!;
    calls.push(name);
    if (name === "scan") await onScan?.();
    return (
      functions[name as keyof typeof functions] as unknown as {
        _handler: (ctx: unknown, args: unknown) => Promise<unknown>;
      }
    )._handler(base.ctx, args);
  };
  base.put("seasons", "old", { name: "2024-25", year: 2025 });
  base.put("seasons", "new", { name: "2025-26", year: 2026 });
  base.put("owners", "owner", { firstName: "Alex", lastName: "Smith" });
  base.put("franchises", "franchise", { name: "Club", ownerId: "owner" });
  for (const team of ["t1", "t2"])
    base.put("teams", team, { franchiseId: "franchise" });
  return {
    ...base,
    calls,
    onScan: (value?: () => Promise<void>) => (onScan = value),
    read: (options: Partial<PerformanceFilters>) => {
      calls.length = 0;
      return readLeaderboard(
        { runQuery: run, runMutation: run },
        {
          filters: {
            ...filters,
            startDate: "",
            endDate: "",
            seasonIds: ["old", "new"],
            ...options,
          },
        },
      );
    },
  };
}
const total = (seasonId: string, playerId: string, stats: Row): Row => ({
  seasonId,
  playerId,
  gshlTeamIds: ["t1"],
  seasonType: "RS",
  posGroup: "F",
  GP: "10",
  ...stats,
});

void test("a season is scanned once, then every filter reads its snapshot", async () => {
  const f = league();
  // More than one 500-row page.
  for (let i = 0; i < 1100; i++) {
    f.put("players", `p${i}`, { fullName: `Player ${i}` });
    f.put(
      "playerTotalStatLines",
      `old-${i}`,
      total("old", `p${i}`, { G: String(i), A: 2000 - i, GP: 1 + (i % 80) }),
    );
  }
  f.put("playerTotalStatLines", "new-0", total("new", "p0", { G: "5000" }));
  const first = await f.read({ kind: "playerTotal" });
  assert.equal(f.calls.filter((name) => name === "scan").length, 4);
  assert.equal(first.rows.length, 100);
  assert.deepEqual(
    first.rows.slice(0, 2).map(({ id, name, season, period, team }) => ({
      id,
      name,
      season,
      period,
      team,
    })),
    [
      {
        id: "new-0",
        name: "Player 0",
        season: "2025-26",
        period: "RS",
        team: "Club",
      },
      {
        id: "old-1099",
        name: "Player 1099",
        season: "2024-25",
        period: "RS",
        team: "Club",
      },
    ],
  );
  const assists = await f.read({
    kind: "playerTotal",
    stat: "A",
    direction: "asc",
    minimumGames: 80,
  });
  assert.deepEqual(f.calls, ["rank", "hydrate"]);
  assert.equal(assists.rows[0]?.id, "old-1039");
  assert.ok(assists.rows.every((row) => Number(row.stats.GP) >= 80));
});

void test("source writes, including deletes, retire only that season's snapshot", async () => {
  const f = league();
  f.put("playerTotalStatLines", "a", total("old", "p", { G: 1 }));
  f.put("playerTotalStatLines", "b", total("new", "p", { G: 2 }));
  await f.read({ kind: "playerTotal" });
  await f.ctx.db.patch("a" as never, { G: 9 } as never);
  await invalidatePerformanceSnapshot(f.ctx.db, "playerTotalStatLines", "old");
  const changed = await f.read({ kind: "playerTotal" });
  assert.equal(f.calls.filter((name) => name === "scan").length, 1);
  assert.equal(changed.rows[0]?.stats.G, 9);
  await f.ctx.db.delete("a" as never);
  await invalidatePerformanceSnapshot(f.ctx.db, "playerTotalStatLines", "old");
  assert.deepEqual(
    (await f.read({ kind: "playerTotal" })).rows.map((row) => row.id),
    ["b"],
  );
});

void test("a write during a build discards the build instead of storing stale rows", async () => {
  const f = league();
  f.put("playerTotalStatLines", "a", total("old", "p", { G: 1 }));
  const write = async () => {
    await f.ctx.db.patch("a" as never, { G: 7 } as never);
    await invalidatePerformanceSnapshot(
      f.ctx.db,
      "playerTotalStatLines",
      "old",
    );
  };
  let writes = 0;
  f.onScan(async () => {
    if (writes++ === 0) await write();
  });
  const result = await f.read({ kind: "playerTotal", seasonIds: ["old"] });
  assert.equal(result.rows[0]?.stats.G, 7);
  assert.equal(f.calls.filter((name) => name === "storeSnapshot").length, 2);
  // Constant writes end in a clear message, never a partial leaderboard.
  await write();
  f.onScan(write);
  await assert.rejects(
    f.read({ kind: "playerTotal", seasonIds: ["old"] }),
    /being updated/,
  );
});

void test("a changed season calendar rebuilds regular-season grades", async () => {
  const f = league();
  const row = total("new", "p", {
    Rating: 150,
    ratingVersion: MARKET_RATING_VERSION,
    ratingAppearances: 55,
    GS: 55,
  });
  f.put("playerTotalStatLines", "a", row);
  const grade = async () =>
    (await f.read({ kind: "playerTotal", stat: "Rating" })).rows[0]?.stats
      .Rating;
  assert.equal(
    await grade(),
    gshlPerformanceRating(row, "playerTotalStatLines", 2026),
  );
  const season = {
    year: 2026,
    nhlSchedule: { cutoffGames: 600, totalGames: 1312, clubs: 32 },
  };
  await f.ctx.db.patch("new" as never, season as never);
  assert.equal(
    await grade(),
    gshlPerformanceRating(row, "playerTotalStatLines", season),
  );
  assert.equal(f.calls.filter((name) => name === "scan").length, 1);
});

void test("careers add up every season before ranking and floor combined games", async () => {
  const f = league();
  for (let i = 0; i <= 100; i++)
    f.put(
      "playerTotalStatLines",
      `old-${i}`,
      total("old", `p${i}`, { G: i === 100 ? 9 : 10 }),
    );
  f.put(
    "playerTotalStatLines",
    "new-100",
    total("new", "p100", { G: 9, gshlTeamIds: ["t2"] }),
  );
  const result = await f.read({ kind: "playerCareer" });
  assert.equal(result.rows.length, 100);
  assert.equal(result.rows[0]?.playerId, "p100");
  assert.equal(result.rows[0]?.stats.G, 18);
  assert.deepEqual(result.rows[0]?.teamIds, ["t1", "t2"]);
  const veterans = await f.read({ kind: "playerCareer", minimumGames: 20 });
  assert.deepEqual(f.calls, ["rank", "hydrate"]);
  assert.deepEqual(
    veterans.rows.map((row) => row.playerId),
    ["p100"],
  );
});

void test("team careers group by owner and playoffs exclude the losers' tournament", async () => {
  const f = league();
  for (const [id, seasonId, gshlTeamId, seasonType, P] of [
    ["a", "old", "t1", "PO", 10],
    ["b", "new", "t2", "PO", 20],
    ["c", "new", "t2", "LT", 400],
  ] as const)
    f.put("teamSeasonStatLines", id, {
      seasonId,
      gshlTeamId,
      seasonType,
      P,
      GP: 5,
    });
  const result = await f.read({
    kind: "teamCareer",
    stat: "P",
    seasonType: "PO",
  });
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0]?.ownerName, "Alex Smith");
  assert.equal(result.rows[0]?.stats.P, 30);
});

void test("weekly records use their week's season type and share player and season reads", async () => {
  const f = league();
  f.put("players", "p", { fullName: "Player" });
  f.put("weeks", "w1", { seasonId: "new", weekNum: 7, weekType: "RS" });
  f.put("weeks", "w2", { seasonId: "new", weekNum: 8, weekType: "PO" });
  for (const [id, weekId] of [
    ["a", "w1"],
    ["b", "w2"],
    ["c", "w1"],
  ])
    f.put("playerWeekStatLines", id!, {
      seasonId: "new",
      weekId,
      playerId: "p",
      gshlTeamId: "t1",
      posGroup: "F",
      GP: 3,
      G: 1,
    });
  const result = await f.read({ kind: "playerWeek", seasonType: "RS" });
  assert.deepEqual(
    result.rows.map(({ id, period, name }) => [id, period, name]),
    [
      ["c", "Week 7", "Player"],
      ["a", "Week 7", "Player"],
    ],
  );
  const reads: string[] = [];
  const db = {
    ...f.ctx.db,
    get: async (id: string) => {
      reads.push(id);
      return f.get(id);
    },
  };
  await hydrateLeaders(
    { ...f.ctx, db },
    { kind: "playerWeek", rows: result.rows },
  );
  for (const id of ["p", "w1", "new", "t1"])
    assert.equal(reads.filter((read) => read === id).length, 1, id);
});

void test("season rating leaders apply the sample floor of the whole season", async () => {
  const f = league();
  for (const [id, GP, seasonRating] of [
    ["short", 10, 99],
    ["regular", 40, 70],
    ["star", 80, 90],
  ] as const)
    f.put("playerNhlStatLines", id, {
      seasonId: "new",
      playerId: id,
      posGroup: "F",
      GP,
      seasonRating,
    });
  const leaders = async (minimumGames?: number) =>
    (
      await f.read({
        kind: "playerNhl",
        stat: "seasonRating",
        ...(minimumGames ? { minimumGames } : {}),
      })
    ).rows.map((row) => row.id);
  assert.deepEqual(await leaders(), ["star", "regular"]);
  assert.deepEqual(await leaders(1), ["short", "star", "regular"]);
});

void test("team days filter dates and season types inside the snapshot", async () => {
  const f = league();
  f.put("weeks", "regular-week", { seasonId: "new", weekType: "RS" });
  f.put("weeks", "playoff-week", { seasonId: "new", weekType: "PO" });
  for (const date of ["2026-01-01", "2026-01-02", "2026-01-03"])
    f.put("teamDayStatLines", date, {
      seasonId: "new",
      gshlTeamId: "t1",
      date,
      weekId: date === "2026-01-03" ? "playoff-week" : "regular-week",
      GP: 1,
      G: 1,
    });
  const result = await f.read({
    kind: "teamDay",
    startDate: "2026-01-02",
    endDate: "2026-01-02",
  });
  assert.deepEqual(
    result.rows.map((row) => row.period),
    ["2026-01-02"],
  );
  const playoffs = await f.read({ kind: "teamDay", seasonType: "PO" });
  assert.deepEqual(playoffs.rows.map((row) => row.period), ["2026-01-03"]);
});

void test("signed-out users cannot trigger a snapshot build", async () => {
  const f = league();
  f.put("playerTotalStatLines", "a", total("old", "p", { G: 1 }));
  f.signIn(null);
  await assert.rejects(f.read({ kind: "playerTotal" }), /Unauthenticated/);
  assert.deepEqual(f.rows("performanceSnapshots"), []);
  assert.ok(!f.calls.includes("beginSnapshot"));
});

void test("cached team grades retain signed impact for ties and exclude null scores", async () => {
  const f = league();
  for (const [id, performanceRating, performanceImpact] of [
    ["a", 80, 2],
    ["z", 80, 1],
    ["skip", null, null],
  ] as const)
    f.put("teamWeekStatLines", id, {
      seasonId: "new",
      weekId: "w1",
      gshlTeamId: "t1",
      GP: 1,
      performanceRating,
      performanceImpact,
    });
  for (let i = 0; i < 2; i++) {
    const result = await f.read({ kind: "teamWeek", stat: "Rating" });
    assert.deepEqual(
      result.rows.map((row) => row.id),
      ["a", "z"],
    );
  }
});

void test("grade candidates order ties by impact within the same 100-row read budget", async () => {
  const { ctx, calls } = fixture(undefined, true, true, 1000);
  const result = await readRank(ctx, {
    filters: {
      ...filters,
      stat: "Rating",
      position: "skater",
      startDate: "",
      endDate: "",
    },
  });
  assert.ok(
    calls.includes("by_source_seasonId_position_scores_Rating_impact_sourceId"),
  );
  assert.deepEqual(
    calls.filter((c) => Array.isArray(c) && c[0] === "take"),
    [["take", 100]],
  );
  assert.equal(result.rows[0]?.id, "line-0");
  assert.equal(result.rows.at(-1)?.id, "line-99");
});
void test("a concurrent reader cannot supersede a live snapshot build", async () => {
  const f = league();
  const begin = (
    beginSnapshot as unknown as {
      _handler: (
        ctx: unknown,
        args: unknown,
      ) => Promise<{ id: string; build: number } | null>;
    }
  )._handler;
  const args = { seasonId: "old", table: "playerTotalStatLines" };
  const first = await begin(f.ctx, args);
  assert.ok(first);
  assert.equal(await begin(f.ctx, args), "busy");
  f.get(first.id)!.buildStartedAt = 1;
  assert.equal((await begin(f.ctx, args))?.build, first.build + 1);
});
