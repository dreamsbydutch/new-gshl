import assert from "node:assert/strict";
import test from "node:test";
import { powerRankingsPreview, scoreboardPower } from "./frontend";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";

void test("matchup ranks preserve entering snapshots and cap future weeks at current power", async () => {
  const f = mutationFixture();
  f.put("seasons", "season", { name: "Test", isActive: true });
  f.put("teams", "team", { seasonId: "season", name: "Team" });
  const today = "2026-11-01";
  for (const [id, startDate, rank] of [
    ["past", "2000-01-01", 7],
    ["current", today, 2],
    ["future", "2026-11-02", 1],
    ["missing", "1999-01-01", null],
  ] as const) {
    f.put("weeks", id, {
      seasonId: "season",
      startDate,
      weekNum: 1,
      weekType: "RS",
    });
    if (rank)
      f.put("teamWeekStatLines", id + "stat", {
        seasonId: "season",
        weekId: id,
        gshlTeamId: "team",
        powerRk: rank,
      });
  }
  f.put("teamSeasonStatLines", "total", {
    seasonId: "season",
    seasonType: "RS",
    gshlTeamId: "team",
    powerRk: 3,
  });
  const ranks = async (weekId: string) => {
    const result = (await invokeMutation(powerRankingsPreview, f.ctx, {
      seasonId: "season",
      take: 8,
      weekId,
      referenceDate: today,
    })) as { entries: { rank: number }[] };
    return result.entries.map((entry) => entry.rank);
  };
  const strip = (await invokeMutation(scoreboardPower, f.ctx, {
    seasonId: "season",
    weekIds: ["past", "current", "future"],
    referenceDate: today,
  })) as { power: { entries: { rank: number }[] } }[];
  assert.deepEqual(
    strip.map((row) => row.power.entries[0]?.rank),
    [7, 2, 2],
  );
  await assert.rejects(
    invokeMutation(scoreboardPower, f.ctx, {
      seasonId: "season",
      weekIds: ["past", "current", "future", "missing"],
      referenceDate: today,
    }),
    /three/,
  );
  assert.deepEqual(await ranks("past"), [7]);
  assert.deepEqual(await ranks("current"), [2]);
  assert.deepEqual(await ranks("future"), [2]);
  assert.deepEqual(await ranks("missing"), []);
});

void test("active week without a ranking snapshot uses the latest prior rankings, never future ranks", async () => {
  const f = mutationFixture();
  f.put("seasons", "season", { name: "Test", isActive: true });
  f.put("teams", "team", { seasonId: "season", name: "Team" });
  for (const [id, startDate, endDate, rank] of [
    ["past", "2026-11-02", "2026-11-08", 7],
    ["current", "2026-11-09", "2026-11-15", null],
    ["future", "2026-11-16", "2026-11-22", 1],
  ] as const) {
    f.put("weeks", id, {
      seasonId: "season",
      startDate,
      endDate,
      weekNum: 1,
      weekType: "RS",
    });
    f.put("teamWeekStatLines", id + "stat", {
      seasonId: "season",
      weekId: id,
      gshlTeamId: "team",
      powerRk: rank,
    });
  }
  const result = (await invokeMutation(powerRankingsPreview, f.ctx, {
    seasonId: "season",
    weekId: "current",
    referenceDate: "2026-11-15",
    take: 8,
  })) as { entries: { rank: number }[] };
  assert.deepEqual(
    result.entries.map((entry) => entry.rank),
    [7],
  );
});

void test("past matchup without a snapshot falls back to its nearest older ranked week", async () => {
  const f = mutationFixture();
  f.put("seasons", "season", { name: "Test", isActive: true });
  f.put("teams", "team", { seasonId: "season", name: "Team" });
  for (const [id, weekNum, startDate, endDate, rank] of [
    ["older", 5, "2026-10-19", "2026-10-25", 8],
    ["ranked", 6, "2026-10-26", "2026-11-01", 7],
    ["past", 7, "2026-11-02", "2026-11-08", null],
    ["current", 8, "2026-11-09", "2026-11-15", 2],
    ["future", 9, "2026-11-16", "2026-11-22", 1],
  ] as const) {
    f.put("weeks", id, {
      seasonId: "season",
      startDate,
      endDate,
      weekNum,
      weekType: "RS",
    });
    f.put("teamWeekStatLines", id + "stat", {
      seasonId: "season",
      weekId: id,
      gshlTeamId: "team",
      powerRk: rank,
    });
  }
  const result = (await invokeMutation(powerRankingsPreview, f.ctx, {
    seasonId: "season",
    weekId: "past",
    referenceDate: "2026-11-15",
    take: 8,
  })) as {
    latestWeek: { weekNum: number } | null;
    entries: { rank: number }[];
  };
  assert.deepEqual(
    result.entries.map((entry) => entry.rank),
    [7],
  );
  assert.deepEqual(result.latestWeek, { weekNum: 6 });
});
