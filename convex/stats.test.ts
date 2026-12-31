import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";
import {
  performanceLine,
  snapshotColumns,
  snapshotVersion,
} from "../src/lib/utils/features/performance-snapshot";
import assert from "node:assert/strict";
import test from "node:test";
import { browse } from "./stats";
import {
  gshlPerformanceRating,
  MARKET_RATING_VERSION,
} from "../src/lib/utils/domain/gshl-performance-rating";
import type { StatsResult } from "../src/lib/types/stats-browser";

const read = (
  browse as unknown as {
    _handler: (ctx: unknown, args: unknown) => Promise<StatsResult>;
  }
)._handler;
const args = {
  seasonId: "season",
  seasonType: "RS",
  position: "skater",
  stat: "P",
  direction: "desc",
  page: 0,
};
function fixture(source: Record<string, unknown>[]) {
  const indexes: {
    table: string;
    index: string;
    scope: Record<string, unknown>;
  }[] = [];
  const docs: Record<string, unknown> = {
    season: { _id: "season" },
    team: { _id: "team", seasonId: "season", franchiseId: "franchise" },
    franchise: { _id: "franchise", ownerId: "owner", abbr: "ABC" },
    player: { _id: "player", fullName: "Test Player", nhlPos: ["LW"] },
    week: { _id: "week", seasonId: "season" },
    wrong: { _id: "wrong", seasonId: "elsewhere" },
  };
  return {
    indexes,
    ctx: {
      db: {
        get: (id: string) => Promise.resolve(docs[id] ?? null),
        query: (table: string) => ({
          withIndex: (index: string, callback: (q: unknown) => unknown) => {
            const scope: Record<string, unknown> = {};
            const q = {
              eq: (key: string, value: unknown) => {
                scope[key] = value;
                return q;
              },
            };
            callback(q);
            if (table === "performanceSnapshots")
              return { unique: async () => null };
            indexes.push({ table, index, scope });
            return {
              take: (limit: number) => Promise.resolve(source.slice(0, limit)),
            };
          },
        }),
      },
    },
  };
}
const performance = {
  _id: "line",
  playerId: "player",
  gshlTeamIds: ["team"],
  seasonType: "RS",
  nhlPos: ["LW"],
  nhlTeam: ["TOR"],
  posGroup: "F",
  GP: 2,
  P: 3,
  secret: "excluded",
};

void test("public stats expose a narrow projection and use a season/type index without requiring an account", async () => {
  const setup = fixture([performance]);
  const result = await read(setup.ctx, args);
  assert.equal(result.rows[0]?.name, "Test Player");
  assert.equal(result.rows[0]?.teams[0]?.name, "ABC");
  assert.equal(JSON.stringify(result).includes("excluded"), false);
  assert.deepEqual(setup.indexes[0]?.scope, {
    seasonId: "season",
    seasonType: "RS",
  });
});

void test("stats filters and labels use GSHL positions even with Yahoo stat-line eligibility", async () => {
  const setup = fixture([{ ...performance, nhlPos: ["C", "LW"] }]);
  assert.deepEqual((await read(setup.ctx, args)).rows[0]?.positions, ["LW"]);
  assert.equal(
    (await read(setup.ctx, { ...args, position: "C" })).rows.length,
    0,
  );
});

void test("team selection reads contributions rather than filtering full-season totals by current ownership", async () => {
  const setup = fixture([{ ...performance, gshlTeamId: "team", P: 1 }]);
  const result = await read(setup.ctx, { ...args, teamId: "team" });
  assert.equal(setup.indexes[0]?.table, "playerSplitStatLines");
  assert.equal(setup.indexes[0]?.scope.gshlTeamId, "team");
  assert.equal(result.rows[0]?.stats.P, 1);
});

void test("week scope rejects cross-season ids and never silently truncates a large selection", async () => {
  const setup = fixture([performance]);
  await assert.rejects(
    read(setup.ctx, { ...args, weekId: "wrong" }),
    /week in this season/,
  );
  await read(setup.ctx, { ...args, weekId: "week" });
  assert.equal(setup.indexes[0]?.scope.weekId, "week");
  const oversized = fixture(Array.from({ length: 2001 }, () => performance));
  await assert.rejects(read(oversized.ctx, args), /selection is too large/);
});

void test("browse passes the season calendar year to performanceDisplayStats for totals and splits", async () => {
  const rated = {
    ...performance,
    Rating: 150,
    ratingVersion: MARKET_RATING_VERSION,
    ratingAppearances: 55,
    GP: 55,
    GS: 55,
  };
  const makeSetup = (source: Record<string, unknown>[]) => {
    const setup = fixture(source);
    const baseGet = setup.ctx.db.get;
    setup.ctx.db.get = (id: string) =>
      id === "season"
        ? Promise.resolve({ _id: "season", year: 2020 })
        : baseGet(id);
    return setup;
  };
  const expectedTotal = gshlPerformanceRating(
    rated,
    "playerTotalStatLines",
    2020,
  );
  const fallbackTotal = gshlPerformanceRating(rated, "playerTotalStatLines");
  assert.notEqual(expectedTotal, fallbackTotal);

  const totalResult = await read(makeSetup([rated]).ctx, {
    ...args,
    stat: "Rating",
  });
  assert.equal(totalResult.rows[0]?.stats.Rating, expectedTotal);

  const split = { ...rated, gshlTeamId: "team" };
  const expectedSplit = gshlPerformanceRating(
    split,
    "playerSplitStatLines",
    2020,
  );
  const splitResult = await read(makeSetup([split]).ctx, {
    ...args,
    teamId: "team",
    stat: "Rating",
  });
  assert.equal(splitResult.rows[0]?.stats.Rating, expectedSplit);
});

void test("season browsing reuses compact totals with matching positions and grades", async () => {
  const f = mutationFixture();
  const season = { year: 2027 };
  f.put("seasons", "season", season);
  f.put("players", "player", { fullName: "Test Player" });
  f.put("performanceSnapshots", "snap", {
    table: "playerTotalStatLines",
    seasonId: "season",
    status: "ready",
    rows: 1,
    version: snapshotVersion(season),
  });
  const line = performanceLine(
    "playerTotal",
    {
      ...performance,
      ratingAppearances: 2,
      performanceRating: 79,
      performanceRatingVersion: "gshl-position-v1",
    },
    season,
  );
  for (const column of snapshotColumns([line]))
    f.put("performanceSnapshotColumns", column.name, {
      ...column,
      snapshotId: "snap",
    });
  const result = await invokeMutation(browse, f.ctx, {
    ...args,
    position: "LW",
  });
  assert.equal(result.rows[0]?.stats.Rating, 79);
  assert.deepEqual(result.rows[0]?.nhlTeams, ["TOR"]);
});
