import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import {
  activity,
  nhlSeasonRatings,
  ownerDraftHistory,
  publishActivityDay,
  publishPeerRanks,
  publishRosterTenures,
} from "./frontend";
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
