import { scan } from "./notificationScanner";
import { notifyState } from "./draft";
import {
  draftPublication,
  scoreDraftPicks,
} from "../src/lib/utils/domain/draft-merit";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import {
  rosterRankings,
  talentPlayersPage,
  ownerRankingSeason,
  powerRankingsPreview,
  teamWeekStats,
  activity,
  playerGameRatings,
  rebuildRankings,
  nhlSeasonRatings,
  draftReport,
  draftContracts,
  ownerDraftHistory,
  publishActivityDay,
  publishPeerRanks,
  publishRosterTenures,
} from "./frontend";
import { powerHistory } from "./standings";
import { invalidateDay } from "./lib/activityDays";
import { invalidatePerformanceSnapshot } from "./lib/performanceSnapshots";

const seasonId = "s";
type Fixture = ReturnType<typeof mutationFixture>;

/** Count the documents each table's queries and `get` return. */
function counted(f: Fixture) {
  const reads: Record<string, number> = {};
  const wrap = (query: object, table: string): object =>
    new Proxy(query, {
      get: (target, key) => {
        const method = Reflect.get(target, key) as (...a: unknown[]) => unknown;
        return (...args: unknown[]) => {
          const result = method.apply(target, args);
          if (!["collect", "take", "first", "unique"].includes(String(key)))
            return wrap(result as object, table);
          return (result as Promise<unknown>).then((value) => {
            const size = Array.isArray(value) ? value.length : value ? 1 : 0;
            reads[table] = (reads[table] ?? 0) + size;
            return value;
          });
        };
      },
    });
  const db = f.ctx.db as unknown as {
    query: (table: string) => object;
    get: (id: string) => Promise<unknown>;
  };
  const ctx = {
    ...f.ctx,
    db: {
      ...db,
      query: (table: string) => wrap(db.query(table), table),
      get: (id: string) => {
        reads[`get:${id}`] = (reads[`get:${id}`] ?? 0) + 1;
        return db.get(id);
      },
    },
  } as unknown as Fixture["ctx"];
  return { ctx, reads };
}

const day = (offset: number) =>
  new Date(Date.UTC(2025, 9, 7 + offset)).toISOString().slice(0, 10);

/** Two teams over 40 days; `a` leaves t1 on day 5 and returns on day 9. */
function draftSeason() {
  const f = mutationFixture();
  f.put("seasons", seasonId, {
    name: "2025-26",
    year: "2026",
    isActive: false,
    startDate: day(0),
    endDate: day(39),
  });
  for (let week = 0; week < 6; week++)
    f.put("weeks", `w${week}`, {
      seasonId,
      weekNum: week + 1,
      startDate: day(week * 7),
      endDate: day(Math.min(week * 7 + 6, 39)),
    });
  for (const n of [1, 2]) {
    f.put("owners", `o${n}`, {});
    f.put("franchises", `f${n}`, { ownerId: `o${n}`, name: `F${n}` });
    f.put("teams", `t${n}`, { seasonId, franchiseId: `f${n}` });
  }
  const rosters: [string, string][] = [
    ["a", "t1"],
    ["b", "t1"],
    ["c", "t2"],
    ["d", "t2"],
  ];
  rosters.forEach(([playerId, gshlTeamId], i) => {
    f.put("players", playerId, { fullName: playerId.toUpperCase() });
    f.put("draftPicks", `p${i}`, {
      seasonId,
      round: 1 + (i % 2),
      pick: i + 1,
      gshlTeamId,
      playerId,
      isSigning: false,
    });
    f.put("playerTotalStatLines", `total-${playerId}`, {
      seasonId,
      seasonType: "RS",
      playerId,
      Rating: 80 - i * 10,
      G: 10 + i,
    });
    f.put("playerSplitStatLines", `split-${playerId}`, {
      seasonId,
      seasonType: "RS",
      playerId,
      gshlTeamId,
      Rating: 80 - i * 10,
    });
    f.put("contracts", `contract-${playerId}`, {
      playerId,
      ownerId: `o${gshlTeamId.slice(1)}`,
      contractSalary: 1_000_000,
      startDate: day(-30),
      expiryDate: day(300),
      signingDate: day(-60),
      signingStatus: "UFA",
      expiryStatus: "UFA",
    });
    for (let n = 0; n < 40; n++) {
      if (playerId === "a" && n >= 5 && n < 9) continue;
      f.put("playerDayStatLines", `${playerId}-${n}`, {
        seasonId,
        weekId: `w${Math.floor(n / 7)}`,
        playerId,
        gshlTeamId,
        date: day(n),
      });
    }
  });
  return f;
}

const history = (f: Fixture, review = false, ctx = f.ctx) =>
  invokeMutation(ownerDraftHistory, ctx, {
    detailOnly: true,
    ownerId: "o1",
    seasonId,
    review,
  });

async function publishTenures(f: Fixture) {
  let steps = 0;
  let result: { done: boolean; through: string | null };
  do {
    result = await invokeMutation(publishRosterTenures, f.ctx, {
      seasonId,
      preview: false,
    });
    steps++;
  } while (!result.done && steps < 10);
  return { ...result, steps };
}

void test("stored roster runs give the same draft history without daily reads", async () => {
  const f = draftSeason();
  const live = await history(f);
  await invokeMutation(publishRosterTenures, f.ctx, {
    seasonId,
    preview: true,
  });
  assert.equal(f.rows("rosterTenures").length, 0);
  assert.deepEqual(await publishTenures(f), {
    done: true,
    through: day(39),
    steps: 3,
  });
  const { ctx, reads } = counted(f);
  assert.deepEqual(await history(f, false, ctx), live);
  assert.equal(reads.playerDayStatLines ?? 0, 0);
  assert.equal(reads.contracts, 2);
  assert.equal(reads.playerTotalStatLines, 2);
});

void test("a corrected roster day is read live until it is stored again", async () => {
  const f = draftSeason();
  await publishTenures(f);
  for (const offset of [36, 12]) {
    const row = f
      .rows("playerDayStatLines")
      .find((r) => r._id === `a-${offset}`)!;
    await invalidateDay(f.ctx.db, "playerDayStatLines", row);
    await f.ctx.db.delete(row._id as never);
    const corrected = await history(f);
    assert.equal(f.rows("rosterTenureProgress")[0]!.through, day(offset - 1));
    await publishTenures(f);
    const { ctx, reads } = counted(f);
    assert.deepEqual(await history(f, false, ctx), corrected);
    assert.equal(reads.playerDayStatLines ?? 0, 0);
  }
  const saved = f.rows("rosterTenures").find((r) => r.teamId === "t1")!;
  const player = (
    saved.players as { playerId: string; runs: string[][] }[]
  ).find((row) => row.playerId === "a")!;
  assert.deepEqual(player.runs, [
    [day(0), day(4)],
    [day(9), day(11)],
    [day(13), day(35)],
    [day(37), day(39)],
  ]);
});

void test("only a draft review carries season stats, limited to the owner", async () => {
  const f = draftSeason();
  assert.equal((await history(f)).totals, undefined);
  const review = await history(f, true);
  assert.deepEqual(review.totals?.map((row) => row.playerId).sort(), [
    "a",
    "b",
  ]);
  assert.equal(review.picks.length, 2);
});

void test("season ratings publish with peer ranks and are withdrawn by a new stat line", async () => {
  const f = mutationFixture();
  f.put("seasons", seasonId, { year: "2026" });
  for (const [i, overallRating] of [90, 70].entries())
    f.put("playerNhlStatLines", `n${i}`, {
      seasonId,
      playerId: `p${i}`,
      posGroup: "F",
      nhlTeam: ["CGY"],
      GP: "40",
      seasonRating: 50 + i,
      overallRating,
      hockeyRating: { large: "detail" },
    });
  const read = (ctx = f.ctx) =>
    invokeMutation(nhlSeasonRatings, ctx, { seasonId });
  const live = await read();
  await invokeMutation(publishPeerRanks, f.ctx, { seasonId, preview: false });
  const { ctx, reads } = counted(f);
  assert.deepEqual(await read(ctx), live);
  assert.equal(reads.playerNhlStatLines ?? 0, 0);
  assert.doesNotMatch(JSON.stringify(live), /hockeyRating/);

  await f.ctx.db.patch("n1" as never, { overallRating: 95 } as never);
  await invalidatePerformanceSnapshot(f.ctx.db, "playerNhlStatLines", seasonId);
  assert.equal(f.rows("nhlSeasonRatings").length, 0);
  assert.match(JSON.stringify(await read()), /"overallRating":95/);
});

void test("a grouped activity preview names only players it can show", async () => {
  const f = mutationFixture();
  f.put("seasons", seasonId, { startDate: day(0), endDate: day(39) });
  f.put("franchises", "f1", { name: "F1" });
  f.put("teams", "t1", { seasonId, franchiseId: "f1" });
  // One player is replaced every day.
  for (let n = 0; n < 12; n++) {
    f.put("players", `p${n}`, { fullName: `P${n}` });
    f.put("playerDayStatLines", `d${n}`, {
      seasonId,
      weekId: "w0",
      gshlTeamId: "t1",
      playerId: `p${n}`,
      date: day(n),
    });
  }
  const args = { seasonId, take: 2, grouped: true };
  const live = await invokeMutation(activity, f.ctx, args);
  for (let n = 0; n < 12; n++)
    await invokeMutation(publishActivityDay, f.ctx, {
      seasonId,
      date: day(n),
      preview: false,
    });
  const { ctx, reads } = counted(f);
  assert.deepEqual(await invokeMutation(activity, ctx, args), live);
  assert.ok((live as unknown[]).length > 0);
  // Only the lookup of the latest played day.
  assert.equal(reads.playerDayStatLines, 1);
  const named = Object.keys(reads).filter((key) => /^get:p\d+$/.test(key));
  assert.ok(named.length > 0 && named.length <= 4, named.join());
});

void test("game log sends only grades and honors corrected null live days", async () => {
  const f = mutationFixture();
  const day = {
    seasonId,
    playerId: "p",
    date: "2026-11-01",
    GP: 1,
    performanceRatingVersion: "gshl-day-v2",
    performanceRating: 81,
  };
  f.put("playerDayHighlights", "old", day);
  f.put("playerDayStatLines", "live", { ...day, performanceRating: null });
  f.put("playerDayStatLines", "other", { ...day, date: "2026-11-02" });
  assert.deepEqual(
    await invokeMutation(playerGameRatings, f.ctx, { seasonId, playerId: "p" }),
    [
      { date: day.date, Rating: null },
      { date: "2026-11-02", Rating: 81 },
    ],
  );
});

void test("verified publication replaces compact NHL, peer and roster grades together", async () => {
  const f = mutationFixture();
  process.env.CONVEX_SERVER_SECRET = "test-only";
  f.put("seasons", seasonId, { year: 2027 });
  f.put("playerNhlStatLines", "line", {
    seasonId,
    playerId: "p",
    posGroup: "F",
    GP: 25,
    seasonRating: 77,
    overallRating: 81,
  });
  f.put("nhlSeasonRatings", "old", { seasonId, rows: [] });
  const { ctx, reads } = counted(f);
  const publish = (expectedStatsRevision: number) =>
    invokeMutation(rebuildRankings, ctx, {
      seasonId,
      serverSecret: "test-only",
      expectedStatsRevision,
    });
  await assert.rejects(publish(1), /changed before publication/);
  assert.deepEqual(f.get("old")?.rows, []);
  await publish(0);
  assert.equal(reads.nhlSeasonRatings, 1);
  assert.match(JSON.stringify(f.get("old")?.rows), /"seasonRating":77/);
  assert.equal(f.rows("nhlPeerRanks").length, 1);
  assert.match(
    JSON.stringify(f.rows("rankingSnapshots")),
    /"overallRating":81/,
  );
});

void test("published power reads a compact snapshot without touching replay data or live stats", async () => {
  const f = mutationFixture();
  f.put("seasons", seasonId, { isActive: true, name: "Test" });
  f.put("franchises", "f", { ownerId: "owner", confId: "conf", name: "Team" });
  f.put("teams", "t", { seasonId, franchiseId: "f", confId: "conf" });
  f.put("weeks", "w", {
    seasonId,
    weekType: "RS",
    weekNum: 1,
    startDate: "2026-01-01",
  });
  const stat = {
    gshlTeamId: "t",
    weekId: "w",
    powerRk: 1,
    powerRating: 61,
    formRating: 62,
    talentRating: 73,
    powerTalentModel: "weekly-roster-overall-v1",
    powerTalentDetails: {
      rosterSize: 20,
      unprovenPlayers: 1,
      unavailablePlayers: 2,
      snapshotDate: day(0),
      reference: "prior",
    },
  };
  f.put("powerSnapshots", "p", { seasonId, rankings: [stat] });
  f.put("teamWeekStatLines", "stat", {
    seasonId,
    ...stat,
    powerObservationId: "archive",
    powerTalentDetails: { overallGrades: { private: [] } },
  });
  const { ctx, reads } = counted(f);
  const history = (await invokeMutation(powerHistory, ctx, { seasonId })) as {
    weeklyStats: unknown[];
  };
  assert.deepEqual(history.weeklyStats, [stat]);
  const preview = (await invokeMutation(powerRankingsPreview, ctx, {
    seasonId,
    take: 8,
    referenceDate: "2026-01-02",
  })) as { entries: { rank: number }[] };
  assert.equal(preview.entries[0]?.rank, 1);
  assert.equal(reads.powerSnapshots, 2);
  for (const table of [
    "get:owner",
    "get:conf",
    "teamWeekStatLines",
    "powerObservations",
    "teamSeasonStatLines",
  ])
    assert.equal(reads[table], undefined);
  const result = await invokeMutation(teamWeekStats, ctx, {
    where: { seasonId },
  });
  assert.doesNotMatch(
    JSON.stringify(result),
    /overallGrades|powerObservationId/,
  );
});
void test("cached preseason uses league dates and keeps category evidence off the wire", async () => {
  const f = mutationFixture();
  f.put("weeks", "opening", {
    seasonId,
    weekType: "RS",
    weekNum: 1,
    startDate: Date.UTC(2026, 9, 1),
  });
  f.put("seasons", seasonId, { name: "Test", isActive: true });
  f.put("teams", "team", { seasonId });
  f.put("preseasonSnapshots", "forecast", {
    seasonId,
    day: "2026-09-30",
    rankings: [
      {
        teamId: "team",
        rank: 1,
        rating: 66,
        projectedWeeklyStats: { G: 4 },
        rosterSize: 15,
        goalieQualification: 1,
      },
    ],
  });
  const { ctx, reads } = counted(f);
  const preview = async (referenceDate: string) =>
    (await invokeMutation(powerRankingsPreview, ctx, {
      seasonId,
      take: 8,
      referenceDate,
    })) as { entries: unknown[] };
  const before = await preview("2026-09-30");
  assert.equal(before.entries.length, 1);
  assert.doesNotMatch(JSON.stringify(before), /projectedWeeklyStats/);
  assert.equal((await preview("2026-10-01")).entries.length, 1);
  assert.equal((await preview("2026-10-02")).entries.length, 0);
  assert.equal(reads.playerNhlStatLines, undefined);
  assert.equal(reads.players, undefined);
});

void test("published draft reviews read only the owner's player lines and picks", async () => {
  const f = draftSeason();
  f.put("teamSeasonStatLines", "team1", {
    seasonId,
    seasonType: "RS",
    gshlTeamId: "t1",
    calderRating: 55,
    calderRk: 1,
    draftMeritSnapshot: JSON.stringify({
      version: 1,
      picks: [
        ["p0", "a", 1, 60],
        ["p1", "b", 2, 50],
      ],
    }),
  });
  f.put("teamSeasonStatLines", "team2", {
    seasonId,
    seasonType: "RS",
    gshlTeamId: "t2",
    calderRating: 45,
    calderRk: 2,
  });
  const { ctx, reads } = counted(f);
  const review = await history(f, true, ctx);
  assert.deepEqual(
    review.picks.map((p) => p.pickRating),
    [60, 50],
  );
  assert.equal(reads.playerTotalStatLines, 2);
  assert.equal(reads.playerSplitStatLines, 2);
  assert.equal(reads.draftPicks, 2);
  const result = await invokeMutation(draftReport, f.ctx, {
    seasonIds: [seasonId],
    ownerId: "o1",
    career: false,
  });
  assert.equal(result.counts[seasonId], 2);
  assert.deepEqual(result.picks, []);
  assert.deepEqual(result.players, []);
  assert.equal(result.ratings.length, 2);
  assert(!JSON.stringify(result).includes("draftMeritSnapshot"));
});

void test("draft review returns league redraft ranks without reading rivals or leaking snapshots", async () => {
  const f = draftSeason();
  const rows = ["t1", "t2"].map((gshlTeamId) => ({
    gshlTeamId,
    performanceRating: 50,
  }));
  const scores = scoreDraftPicks(
    ["a", "b", "c", "d"].map((playerId, i) => ({
      id: "p" + i,
      playerId,
      gshlTeamId: i < 2 ? "t1" : "t2",
      pick: i + 1,
      frozenDraft: { rank: i + 1, impact: 50 - i },
    })),
    ["a", "b", "c", "d"].map((playerId, i) => ({
      playerId,
      seasonType: "RS",
      Rating: [70, 70, 90, 10][i],
    })),
    [],
    new Map(),
    2,
    2026,
  );
  const patches = draftPublication(rows, scores);
  for (const [i, row] of rows.entries())
    f.put("teamSeasonStatLines", "team" + i, {
      seasonId,
      seasonType: "RS",
      ...row,
      ...patches[i],
    });
  const { ctx, reads } = counted(f);
  const result = await history(f, true, ctx);
  assert.deepEqual(
    result.picks.map((p) => p.insight?.redraftRank),
    [2, 2],
  );
  assert.equal(result.picks[0]?.insight?.forecastDelta, 20);
  assert.ok(result.classReview?.day != null);
  f.get(seasonId)!.endDate = "2099-01-01";
  const active = await invokeMutation(draftReport, f.ctx, {
    seasonIds: [seasonId],
    ownerId: "o1",
    career: false,
  });
  assert.equal(active.seasons[0]?.complete, false);
  assert.ok(active.seasons[0]?.capitalRating != null);
  assert.equal(
    active.seasons[0]?.capitalRating,
    result.classReview.capitalRating,
  );
  assert.equal(active.seasons[0]?.capitalEfficiency, undefined);
  assert.equal(reads.playerTotalStatLines, 2);
  assert.equal(reads.draftPicks, 2);
  assert.ok(!JSON.stringify(result).includes("draftMeritSnapshot"));
});

void test("completed drafts and stale clocks do not reread the board", async (t) => {
  const f = draftSeason();
  const now = Date.UTC(2026, 9, 1);
  t.mock.method(Date, "now", () => now);
  f.get(seasonId)!.draftStartAt = now - 3600000;
  const { ctx, reads } = counted(f);
  await invokeMutation(notifyState, ctx, { seasonId, expectedPickId: "p0" });
  assert.equal(reads.draftPicks, undefined);
  await invokeMutation(notifyState, ctx, { seasonId });
  assert.equal(reads.draftPicks, 4);
  await invokeMutation(scan, ctx, {});
  assert.equal(f.scheduled.length, 0);
  await invokeMutation(notifyState, ctx, { seasonId });
  assert.equal(reads.draftPicks, 4);
  f.get(seasonId)!.draftStartAt = now + 600000;
  await invokeMutation(scan, ctx, {});
  assert.equal(f.scheduled.length, 1);
});

void test("every scan recovers a draft whose timer was missed", async (t) => {
  const f = draftSeason();
  const now = Date.UTC(2026, 9, 1, 0, 7);
  t.mock.method(Date, "now", () => now);
  f.get(seasonId)!.draftStartAt = now - 3600000;
  await invokeMutation(scan, f.ctx, {});
  assert.equal(f.scheduled.length, 1);
});

void test("board rights retain long extensions and class cutoffs without salary payloads", async () => {
  const f = draftSeason();
  const start = Date.parse(day(0));
  f.get(seasonId)!.startDate = start;
  const term = {
    playerId: "a",
    ownerId: "o1",
    contractType: ["STANDARD"],
    startDate: Date.UTC(2019, 0),
    expiryDate: Date.UTC(2020, 0),
    signingDate: Date.UTC(2019, 0),
    capHitEndDate: Date.UTC(2028, 0),
    contractSalary: 3000000,
    capHit: 3000000,
    contractLength: 3,
    createdAt: start,
    updatedAt: start,
    seasonId,
  };
  f.put("contracts", "long", term);
  f.put("contracts", "early", {
    ...term,
    expiryDate: Date.UTC(2025, 3, 19),
    capHitEndDate: Date.UTC(2025, 3, 19),
  });
  f.put("contracts", "future", {
    ...term,
    startDate: Date.UTC(2027, 0),
    expiryDate: Date.UTC(2028, 0),
  });
  const { ctx, reads } = counted(f);
  const board = await invokeMutation(draftContracts, ctx, {
    seasonId,
    scope: "board",
  });
  assert.deepEqual(
    board.map((c) => c.id),
    ["long"],
  );
  assert.equal(reads.contracts, 3);
  assert.ok(!("capHit" in board[0]!));
  const classes = await invokeMutation(draftContracts, ctx, {
    seasonId,
    scope: "class",
    offset: 0,
  });
  assert.deepEqual(classes.map((c) => c.id).sort(), ["early", "long"]);
  const trade = await invokeMutation(draftContracts, ctx, {
    seasonId,
    scope: "trade",
  });
  assert.equal(trade.find((c) => c.id === "long")?.capHit, term.capHit);
  assert.ok(
    Buffer.byteLength(JSON.stringify(board)) <
      Buffer.byteLength(JSON.stringify(trade)) / 2,
  );
});

void test("legacy reviews read a single cohort and no other seasons for the owner", async () => {
  const f = draftSeason();
  f.put("teams", "old", { seasonId: "old-season", franchiseId: "f1" });
  for (const n of [1, 2])
    f.put("teamSeasonStatLines", "stat" + n, {
      seasonId,
      seasonType: "RS",
      gshlTeamId: "t" + n,
      calderRating: 50,
    });
  const { ctx, reads } = counted(f);
  await history(f, true, ctx);
  assert.equal(reads.teams, 1);
  assert.equal(reads.draftPicks, 4);
  const report = counted(f);
  await invokeMutation(draftReport, report.ctx, {
    seasonIds: [],
    ownerId: "o1",
    career: false,
  });
  assert.equal(report.reads.teamSeasonStatLines, 1);
});

void test("draft rights fail explicitly before returning a truncated board", async () => {
  const f = draftSeason();
  for (let i = 0; i < 4100; i++)
    f.put("contracts", "c" + i, { expiryDate: Date.UTC(2030, 0) });
  const { ctx, reads } = counted(f);
  await assert.rejects(
    invokeMutation(draftContracts, ctx, { seasonId, scope: "board" }),
    /exceeds capacity/,
  );
  assert.equal(reads.contracts, 4097);
});

void test("older clients retain the draft list and default review during rollout", async () => {
  const f = draftSeason();
  f.put("teamSeasonStatLines", "rated", {
    seasonId,
    gshlTeamId: "t1",
    seasonType: "RS",
    calderRating: 65,
  });
  f.put("seasons", "next", {
    name: "Next",
    year: 2027,
    startDate: "2026-10-01",
  });
  f.put("teams", "new", { seasonId: "next", franchiseId: "f1" });
  const legacy = await invokeMutation(ownerDraftHistory, f.ctx, {
    ownerId: "o1",
  });
  assert.deepEqual(
    legacy.seasons.map((s) => s.id),
    ["next", seasonId],
  );
  assert.equal(legacy.selectedSeasonId, seasonId);
  assert.equal(legacy.picks.length, 2);
  const selected = await invokeMutation(ownerDraftHistory, f.ctx, {
    ownerId: "o1",
    seasonId: "next",
  });
  assert.equal(selected.seasons.length, 2);
  assert.equal(selected.selectedSeasonId, "next");
  const detail = await history(f);
  assert.deepEqual(detail.seasons, []);
  assert.deepEqual(detail.picks, legacy.picks);
});

void test("single-team grade reads retain league ranks and bound the response", async () => {
  const f = mutationFixture();
  const payload = Array.from({ length: 1000 }, (_, i) => ({
    playerId: String(i),
    overallRating: 80,
    overallRk: i + 1,
  }));
  f.put("rankingSnapshots", "snapshot", {
    key: "roster:" + seasonId,
    publishedAt: 1,
    payload,
  });
  const { ctx, reads } = counted(f);
  const result = await invokeMutation(rosterRankings, ctx, {
    seasonId,
    playerIds: ["998"],
  });
  assert.deepEqual(result.grades, [payload[998]]);
  assert.ok(JSON.stringify(result).length < 150);
  assert.deepEqual(reads, { rankingSnapshots: 1 });
});
void test("owner publication uses one power snapshot without loading team weeks", async () => {
  const f = mutationFixture();
  const row = { weekId: "week", gshlTeamId: "t", powerRk: 2 };
  f.put("powerSnapshots", "power", { seasonId, rankings: [row] });
  f.put("teamWeekStatLines", "heavy", { seasonId, ...row });
  const { ctx, reads } = counted(f);
  const result = await invokeMutation(ownerRankingSeason, ctx, { seasonId });
  assert.deepEqual(result.powerRankingStats, [{ ...row, seasonId }]);
  assert.equal(reads.powerSnapshots, 1);
  assert.equal(reads.teamWeekStatLines, undefined);
});
void test("projected WAR pages omit unrelated player data", async () => {
  const f = mutationFixture();
  f.put("players", "player", {
    isActive: true,
    nhlTeam: ["TOR"],
    fullName: "One",
    overallRating: 80,
    salary: 1e6,
    notes: "x".repeat(2000),
  });
  const result = await invokeMutation(talentPlayersPage, f.ctx, {
    paginationOpts: { numItems: 200, cursor: null },
  });
  assert.equal(result.page[0]?.id, "player");
  assert.ok(JSON.stringify(result.page).length < 200);
});

void test("owner signing review compares opening pay with projected RS grades without rival or playoff reads", async () => {
  const f = draftSeason();
  f.get("p0")!.isSigning = true;
  Object.assign(f.get("total-a")!, {
    ratingVersion: "gshl-performance-rating-100-v1",
    Rating: 80,
  });
  f.put("contracts", "renewal", {
    ownerId: "o1",
    playerId: "a",
    signingDate: day(5),
    startDate: day(6),
    expiryDate: day(400),
    contractSalary: 5_000_000,
  });
  const { ctx, reads } = counted(f);
  const result = await history(f, true, ctx);
  assert.equal(result.picks.length, 1);
  assert.equal(result.signings?.length, 1);
  const row = result.signings[0]!;
  assert.equal(row.salary, 1_000_000);
  assert.equal(row.rating, 80);
  assert.equal(row.value, 80 - row.expectedRating!);
  assert.equal(result.signingSummary?.graded, 1);
  assert.equal(result.signingSummary?.rank, null);
  assert.equal(reads.playerTotalStatLines, 2);
  assert.equal(reads.playerSplitStatLines, 1);
  assert.equal(reads["get:c"], undefined);
  assert.equal((await history(f, false)).signings, undefined);
});
