import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import type { PlayerDirectoryEntry, UfaCatalog } from "../src/lib/types";
import { updateById, upsertByCompositeKey } from "./data";
import { playerDirectory, ufaCatalog, ufaHomeCatalog } from "./frontend";
import { deleteAllRows } from "./lib/dataWrites";
import { queueFreeAgentRefresh, syncPlayers } from "./lib/storedLists";
import { refresh, refreshFreeAgents } from "./storedLists";

const DAY = 86_400_000;
type Fixture = ReturnType<typeof mutationFixture>;

function league() {
  const f = mutationFixture();
  const now = Date.now();
  const season = (id: string, year: number, start: number) =>
    f.put("seasons", id, {
      year,
      name: id,
      startDate: now + start * DAY,
      endDate: now + (start + 200) * DAY,
      isActive: id === "current",
    });
  season("past", 2026, -465);
  season("current", 2027, -100);
  season("next", 2028, 265);
  for (const n of [1, 2]) {
    f.put("franchises", `f${n}`, {
      name: `Franchise ${n}`,
      ownerId: `o${n}`,
      isActive: true,
    });
    f.put("teams", `t${n}`, { seasonId: "current", franchiseId: `f${n}` });
  }
  f.put("nhlTeams", "tor", { abbr: "TOR", logoUrl: "logo" });
  const player = (id: string, rank: number, extra = {}) => {
    f.put("players", id, {
      fullName: id,
      firstName: id,
      lastName: id,
      posGroup: "F",
      nhlPos: ["C"],
      nhlTeam: ["TOR"],
      isActive: true,
      isSignable: false,
      isResignable: null,
      overallRk: rank,
      overallRating: 100 - rank,
      currentRk: rank,
      currentRating: 90 - rank,
      salary: 2_000_000,
      birthday: 0,
      updatedAt: now,
      ...extra,
    });
    f.put("playerNhlStatLines", `stats-${id}`, {
      playerId: id,
      seasonId: "current",
      GP: 10,
      G: rank,
      hockeyRating: { secret: true },
    });
  };
  player("free", 1);
  player("lapsed", 2);
  player("signed", 3, { ownerId: "o1" });
  player("unranked", 501);
  player("retired", 4, { isActive: false });
  const contract = (id: string, playerId: string, seasonId: string) =>
    f.put("contracts", id, {
      playerId,
      ownerId: "o1",
      seasonId,
      contractType: ["STANDARD"],
      contractLength: 1,
      contractSalary: 3_000_000,
      capHit: 3_000_000,
      startDate: now + (seasonId === "past" ? -465 : -100) * DAY,
      expiryDate: now + (seasonId === "past" ? -200 : 300) * DAY,
      capHitEndDate: now + (seasonId === "past" ? -200 : 300) * DAY,
      expiryStatus: "UFA",
    });
  contract("old", "lapsed", "past");
  contract("live", "signed", "current");
  return f;
}

const build = async (f: Fixture) => {
  await invokeMutation(refresh, f.ctx, {});
  await invokeMutation(refreshFreeAgents, f.ctx, { force: true });
};
const read = async (f: Fixture, query: unknown): Promise<unknown> =>
  invokeMutation(query as never, f.ctx, {});
const directory = async (f: Fixture) => {
  const rows = (await read(f, playerDirectory)) as PlayerDirectoryEntry[];
  return [...rows].sort((a, b) => a.id.localeCompare(b.id));
};
const catalog = async (f: Fixture, query: unknown = ufaCatalog) =>
  (await read(f, query)) as UfaCatalog;
const signInOwner = (f: Fixture, id: string) => {
  f.put("authUsers", `user-${id}`, {
    role: "owner",
    status: "active",
    email: "owner@example.invalid",
    ownerId: id,
  });
  f.signIn(`user-${id}`);
};

void test("stored lists return exactly what the live tables return", async () => {
  for (const viewer of [null, "o1", "o2"]) {
    const f = league();
    f.signIn(null);
    if (viewer) signInOwner(f, viewer);
    const live = [
      await directory(f),
      await catalog(f),
      await catalog(f, ufaHomeCatalog),
    ] as const;
    assert.deepEqual(
      live[0].map(({ id }) => id),
      ["free", "lapsed", "signed", "unranked"],
    );
    assert.deepEqual(
      live[1].players.map(({ id }) => id),
      ["free", "lapsed"],
    );
    await build(f);
    assert.equal(f.rows("freeAgents").length, 2);
    assert.deepEqual(
      [await directory(f), await catalog(f), await catalog(f, ufaHomeCatalog)],
      live,
    );
    assert.doesNotMatch(JSON.stringify(live), /secret|birthday/);
  }
});

void test("only the viewer's own contracts join the shared list, once each", async () => {
  const f = league();
  await build(f);
  const played = async () =>
    (await catalog(f)).contracts.map((row) => String(row.playerId));
  f.signIn(null);
  assert.deepEqual(await played(), ["lapsed"]);
  signInOwner(f, "o2");
  assert.deepEqual(await played(), ["lapsed"]);
  signInOwner(f, "o1");
  assert.deepEqual(await played(), ["lapsed", "signed"]);
});

void test("player changes reach the directory in the same transaction", async () => {
  const f = league();
  await build(f);
  const before = f.scheduled.length;
  await f.ctx.db.patch("free" as never, { ownerId: "o2" } as never);
  await syncPlayers(f.ctx, ["free" as never]);
  assert.equal(
    (await directory(f)).find(({ id }) => id === "free")?.ownerId,
    "o2",
  );
  // Ownership is not part of the free agent list.
  assert.equal(f.scheduled.length, before);

  await f.ctx.db.patch("free" as never, { currentRating: 12 } as never);
  await f.ctx.db.patch("signed" as never, { currentRating: 13 } as never);
  await syncPlayers(f.ctx, ["free", "signed"] as never);
  await syncPlayers(f.ctx, ["free", "signed"] as never);
  assert.equal(f.scheduled.length, before + 1, "one refresh covers a batch");
  await invokeMutation(refreshFreeAgents, f.ctx, {});
  const [free] = (await catalog(f)).players;
  assert.equal(free?.currentRating, 12);
  // The queue is empty again, so a superseded run does no work.
  assert.equal(await invokeMutation(refreshFreeAgents, f.ctx, {}), null);

  await f.ctx.db.patch("free" as never, { isActive: false } as never);
  await f.ctx.db.patch("retired" as never, { isActive: true } as never);
  await syncPlayers(f.ctx, ["free", "retired"] as never);
  assert.deepEqual(
    (await directory(f)).map(({ id }) => id),
    ["lapsed", "retired", "signed", "unranked"],
  );
});

void test("a signing is not held back by a waiting rating refresh", async () => {
  const f = league();
  await build(f);
  const before = f.scheduled.length;
  await queueFreeAgentRefresh(f.ctx, 900_000);
  await queueFreeAgentRefresh(f.ctx);
  await queueFreeAgentRefresh(f.ctx);
  await queueFreeAgentRefresh(f.ctx, 900_000);
  assert.deepEqual(
    f.scheduled.slice(before).map(({ delay }) => delay),
    [900_000, 0],
  );
});

void test("unchanged rebuilds write nothing", async () => {
  const f = league();
  await build(f);
  const ids = () =>
    ["playerDirectory", "freeAgents"].map((name) =>
      f.rows(name).map(({ _id }) => _id),
    );
  const before = ids();
  assert.deepEqual(await invokeMutation(refresh, f.ctx, {}), {
    players: 4,
    changed: 0,
  });
  assert.deepEqual(
    await invokeMutation(refreshFreeAgents, f.ctx, { force: true }),
    { players: 2, changed: 0 },
  );
  assert.deepEqual(ids(), before);
});

void test("a list for another signing season is ignored", async () => {
  const f = league();
  await build(f);
  for (const row of f.rows("freeAgents"))
    Object.assign(row, { player: { id: "stale" } });
  const marker = f.rows("storedLists").find(({ key }) => key === "freeAgents")!;
  marker.seasonId = "past";
  assert.deepEqual(
    (await catalog(f)).players.map(({ id }) => id),
    ["free", "lapsed"],
  );
});

void test("operator writes keep the lists current or drop them", async (t) => {
  process.env.CONVEX_SERVER_SECRET ??= "test-secret";
  const f = league();
  await build(f);
  const db = {
    serverSecret: process.env.CONVEX_SERVER_SECRET,
    table: "players",
  };
  await invokeMutation(updateById as never, f.ctx, {
    ...db,
    id: "free",
    data: { salary: 4_000_000 },
  });
  await invokeMutation(upsertByCompositeKey as never, f.ctx, {
    ...db,
    keyColumns: ["fullName"],
    rows: [{ fullName: "lapsed", salary: 5_000_000 }],
  });
  assert.deepEqual(
    (await directory(f)).slice(0, 2).map(({ salary }) => salary),
    [4_000_000, 5_000_000],
  );

  await t.test("with no scheduler the live tables take over", async () => {
    process.env.GSHL_SCHEDULED_FUNCTIONS_ENABLED = "false";
    try {
      await queueFreeAgentRefresh(f.ctx);
    } finally {
      delete process.env.GSHL_SCHEDULED_FUNCTIONS_ENABLED;
    }
    const keys = f.rows("storedLists").map(({ key }) => key);
    assert.equal(keys.includes("freeAgents"), false);
    assert.equal((await catalog(f)).players.length, 2);
  });
  await deleteAllRows(f.ctx, "players");
  assert.deepEqual(await directory(f), []);
});
