import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mutationFixture,
  invokeMutation,
} from "../tools/testing/convexMutationFixture";
import {
  transactions,
  indexedTransactions,
  publishTransactions,
} from "./playerHistory";
import { pendingOfferCount } from "./ufa";
import {
  activity,
  lineupShame,
  publishActivityDay,
  publishLineup,
  publishPeerRanks,
  peerRanks,
} from "./frontend";
import { invalidateDay } from "./lib/activityDays";
import { nhlSeasonPeerSnapshot } from "../src/lib/utils/features/player-season-peers";
import type { PlayerNHLStatLine, Season } from "../src/lib/types";
import type { PeerField } from "../src/lib/utils/features/nhl-peer-index";

const seasonId = "s";
void test("transaction lookup preserves all trade assets, isolates seasons, and falls back during import", async () => {
  const f = mutationFixture();
  f.put("teams", "t1", { seasonId, franchiseId: "fr1" });
  f.put("franchises", "fr1", { logoUrl: "logo" });
  const row = {
    seasonId,
    kind: "trade",
    date: "2026-11-02",
    timeShown: "1 pm",
    description: "trade",
    transactionId: "T",
    assets: [
      { playerId: "a", teamId: "t1", teamName: "One" },
      { playerId: "b", teamId: "t2", teamName: "Two" },
      { playerId: "a", teamId: "t1", teamName: "One" },
      { teamId: "t2", teamName: "Two" },
    ],
  };
  f.put("yahooTransactions", "t", row);
  f.put("yahooTransactions", "older", {
    ...row,
    date: "2026-10-01",
    transactionId: "older",
  });
  f.put("yahooTransactions", "other", { ...row, seasonId: "other" });
  const read = (playerId: string) =>
    invokeMutation(indexedTransactions, f.ctx, { seasonId, playerId });
  assert.equal(await read("a"), null);
  await invokeMutation(publishTransactions, f.ctx, { seasonId, preview: true });
  assert.equal(f.rows("transactionLookups").length, 0);
  await invokeMutation(publishTransactions, f.ctx, {
    seasonId,
    preview: false,
  });
  for (const playerId of ["a", "b", "c"]) {
    const before = (await invokeMutation(transactions, f.ctx, {
      playerId,
      seasonId,
      cursor: null,
    })) as { moves: unknown[] };
    assert.deepEqual(await read(playerId), before.moves);
  }
  const check = (await invokeMutation(publishTransactions, f.ctx, {
    seasonId,
    preview: true,
  })) as { changes: number };
  assert.equal(check.changes, 0);
  f.put("yahooTransactions", "late", { ...row, date: "2026-10-01" });
  assert.equal(await read("a"), null);
});

void test("pending count is private, ignores resolved groups and excludes nonpending offers", async () => {
  const f = mutationFixture();
  f.put("authUsers", "me", { ownerId: "mine", status: "active" });
  for (const status of ["open", "resolving", "failed", "closed"]) {
    f.put("ufaOfferGroups", status, { status });
    for (const ownerId of ["mine", "other"])
      f.put("ufaOffers", status + ownerId, {
        ownerId,
        status: "pending",
        groupId: status,
      });
  }
  f.put("ufaOffers", "resolved", {
    ownerId: "mine",
    status: "won",
    groupId: "open",
  });
  const count = () => invokeMutation(pendingOfferCount, f.ctx, {});
  f.signIn(null);
  assert.equal(await count(), 0);
  f.signIn("me");
  assert.equal(await count(), 3);
  f.get("me")!.status = "inactive";
  assert.equal(await count(), 0);
});

void test("daily projections retain adds, drops, names, and stay valid across scoring-only edits", async () => {
  const f = mutationFixture();
  f.put("teams", "t", { seasonId, franchiseId: "fr" });
  f.put("franchises", "fr", { name: "Test" });
  for (const [date, playerId] of [
    ["2026-11-01", "a"],
    ["2026-11-02", "b"],
  ] as const) {
    f.put("players", playerId, { fullName: playerId });
    f.put("playerDayStatLines", "day" + playerId, {
      date,
      playerId,
      seasonId,
      gshlTeamId: "t",
      ADD: 1,
      MS: 1,
    });
  }
  const read = () =>
    invokeMutation(activity, f.ctx, {
      seasonId,
      take: 30,
      grouped: true,
      window: { end: "2026-11-02", days: 1 },
    }) as Promise<{ type: string }[]>;
  const before = await read();
  assert.deepEqual(
    before.map((e) => e.type),
    ["add", "drop"],
  );
  for (const date of ["2026-11-01", "2026-11-02"])
    await invokeMutation(publishActivityDay, f.ctx, {
      seasonId,
      date,
      preview: false,
    });
  assert.deepEqual(await read(), before);
  const day = f.get("dayb")!;
  await invalidateDay(f.ctx.db, "playerDayStatLines", day, { ...day, GP: 1 });
  assert.equal(f.rows("activityDays").length, 2);
  await invalidateDay(f.ctx.db, "playerDayStatLines", day, { ...day, ADD: 0 });
  day.ADD = 0;
  assert.equal(f.rows("activityDays").length, 1);
  assert.deepEqual(
    (await read()).map((e) => e.type),
    ["drop"],
  );
});

void test("finalized totals include open days once, preserve live misses and historical reads", async () => {
  const f = mutationFixture();
  f.put("seasons", seasonId, { name: "S" });
  f.put("weeks", "w", {
    seasonId,
    endDate: Date.parse("2026-11-02"),
    weeklyRefreshCompletedAt: 1,
  });
  f.put("teams", "t", { seasonId, franchiseId: "fr" });
  for (const date of ["2026-11-01", "2026-11-02", "2026-11-03"])
    f.put("teamDayStatLines", date, {
      seasonId,
      date,
      gshlTeamId: "t",
      MS: 1,
      GP: 4,
      GS: 2,
      BS: 1,
    });
  f.put("playerDayStatLines", "p1", {
    seasonId,
    date: "2026-11-04",
    playerId: "a",
    gshlTeamId: "t",
    GP: 1,
    MS: 1,
  });
  const read = () =>
    Promise.all(
      ["2026-11-02", "2026-11-03", "2026-11-04"].map((recentDate) =>
        invokeMutation(lineupShame, f.ctx, { seasonId, recentDate }),
      ),
    );
  const before = await read();
  await invokeMutation(publishLineup, f.ctx, { seasonId, preview: false });
  assert.equal(f.rows("lineupTotals").length, 1);
  assert.deepEqual(await read(), before);
});

void test("published NHL ranks are identical for goalies, skaters, ties, missing and inverse metrics", async () => {
  const f = mutationFixture();
  const season = {
    id: seasonId,
    categories: ["W", "GA", "GAA", "SV%", "G", "A", "P"],
  } as Season;
  const rows = ["F", "D", "G"].flatMap((posGroup) =>
    [0, 1, 1, 3, null].map((v, i) => ({
      seasonId,
      posGroup,
      playerId: posGroup + i,
      GP: i === 0 ? 0 : 5,
      seasonRating: v,
      G: v,
      A: v,
      W: v,
      GA: v,
      GAA: v,
      SVP: v,
    })),
  );
  for (const row of rows) f.put("playerNhlStatLines", row.playerId, row);
  await invokeMutation(publishPeerRanks, f.ctx, { seasonId, preview: false });
  for (const row of rows) {
    const fields = (await invokeMutation(peerRanks, f.ctx, {
      seasonId,
      position: row.posGroup,
    })) as PeerField[];
    const read = (data: typeof rows, index?: PeerField[]) =>
      nhlSeasonPeerSnapshot(
        data as unknown as PlayerNHLStatLine[],
        row.playerId,
        season,
        index,
      );
    assert.deepEqual(read([row], fields), read(rows));
  }
});
