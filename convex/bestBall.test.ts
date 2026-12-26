import assert from "node:assert/strict";
import test from "node:test";
import {
  claim,
  drop,
  exchange,
  openWaivers,
  resolve,
  roster,
} from "./bestBall";
import { leagueDay } from "../src/lib/utils/core/league-day";

type Row = { _id: string; [key: string]: unknown };
function fixture() {
  const day = leagueDay(new Date());
  const tomorrow = new Date(Date.parse(day) + 86400000)
    .toISOString()
    .slice(0, 10);
  const tables: Record<string, Row[]> = {};
  function put(table: string, id: string, fields: Record<string, unknown>) {
    const row: Row = { _id: id, ...fields };
    (tables[table] ??= []).push(row);
    return row;
  }
  put("seasons", "s", { year: "2026", isActive: true });
  for (const [id, startDate, endDate] of [
    ["w", day, day],
    ["next", tomorrow, "2099-12-31"],
  ] as const) {
    put("weeks", id, { seasonId: "s", startDate, endDate });
    for (const team of ["a", "b", "c"])
      put("matchups", id + team, {
        seasonId: "s",
        weekId: id,
        homeTeamId: team,
        awayTeamId: "other",
      });
  }
  for (const team of ["a", "b", "c"]) {
    put("authUsers", "user" + team, {
      status: "active",
      role: "owner",
      ownerId: "owner" + team,
    });
    put("franchises", "f" + team, { ownerId: "owner" + team, isActive: true });
    put("teams", team, { seasonId: "s", franchiseId: "f" + team });
    for (let i = 0; i < 8; i++)
      put("players", team + i, {
        isActive: true,
        ownerId: "owner" + team,
        nhlPos: ["D"],
        posGroup: "D",
      });
  }
  for (let i = 0; i < 4; i++)
    put("players", "free" + i, { nhlPos: ["D"], isActive: true });
  const get = (id: string) =>
    Object.values(tables)
      .flat()
      .find((r) => r._id === id);
  const scheduled: number[] = [];
  const db = {
    get,
    insert: (table: string, fields: Record<string, unknown>) =>
      put(table, table + (tables[table]?.length ?? 0), fields)._id,
    patch: (id: string, fields: Record<string, unknown>) =>
      Object.assign(get(id)!, fields),
    query(table: string) {
      let rows = tables[table] ?? [];
      const range = {
        eq(field: string, value: unknown) {
          rows = rows.filter((r) => r[field] === value);
          return range;
        },
      };
      const builder = {
        withIndex(_name: string, apply: (q: typeof range) => unknown) {
          apply(range);
          return builder;
        },
        collect: () => rows,
        take: (n: number) => rows.slice(0, n),
        first: () => rows[0] ?? null,
        unique: () => {
          assert.ok(rows.length <= 1);
          return rows[0] ?? null;
        },
      };
      return builder;
    },
  };
  const call = async (fn: unknown, args: object, user = "a") =>
    (
      fn as { _handler: (ctx: unknown, args: object) => Promise<unknown> }
    )._handler(
      {
        db,
        auth: { getUserIdentity: () => ({ subject: "user" + user }) },
        scheduler: { runAt: (at: number) => scheduled.push(at) },
      },
      args,
    );
  async function read(teamId = "a", date = day) {
    const result = (await call(roster, { teamId, day: date }, teamId)) as {
      main: string[];
      reserves: string[];
      moves: number;
      adds: number;
      weekId: string;
      revision: number;
      reserved: number;
    };
    return {
      ...result,
      expected: {
        teamId,
        weekId: result.weekId,
        main: result.main,
        revision: result.revision,
      },
    };
  }
  const year = Number(day.slice(0, 4)) + 1;
  function sign(playerId: string, years = 1) {
    get("s")!.year = String(year);
    const expiry = Date.UTC(year + years - 1, 4, 1);
    return put("contracts", "contract-" + playerId, {
      playerId,
      ownerId: get(playerId)!.ownerId,
      contractType: "STANDARD",
      signingDate: Date.parse(day),
      expiryDate: expiry,
      expiryStatus: "RFA",
      contractSalary: 3750000,
      capHit: 3750000,
      capHitEndDate: expiry,
    });
  }
  return { get, call, read, tables, scheduled, tomorrow, put, sign, year };
}

void test("initial starters use live overall talent and saved tiers survive later rating changes", async () => {
  const { get, read, call, tables } = fixture();
  tables.playerNhlStatLines = [];
  for (let i = 0; i < 8; i++) {
    const id = "a" + i;
    get(id)!.overallRating = String(60 + i);
    get(id)!.seasonRating = 90 - i;
    tables.playerNhlStatLines.push({
      _id: "line" + i,
      playerId: id,
      seasonId: "s",
      overallRating: 90 - i,
    });
  }
  const initial = await read();
  assert.deepEqual(initial.main, ["a7", "a6", "a5", "a4"]);
  await call(exchange, {
    ...initial.expected,
    promote: ["a0"],
    demote: ["a7"],
  });
  get("a7")!.overallRating = 100;
  const saved = await read();
  assert.ok(saved.main.includes("a0"));
  assert.ok(saved.reserves.includes("a7"));
});

void test("only the owner can commit, stale requests fail and tiers survive the matchup reset", async () => {
  const { read, call, tomorrow } = fixture();
  const first = await read();
  const args = {
    ...first.expected,
    promote: first.reserves,
    demote: first.main,
  };
  await assert.rejects(call(exchange, args, "b"), /owner/);
  await call(exchange, args);
  await assert.rejects(call(exchange, args), /changed/);
  const saved = await read();
  assert.equal(saved.moves, 4);
  assert.deepEqual(saved.main, first.reserves);
  await assert.rejects(
    call(exchange, { ...saved.expected, promote: ["a0"], demote: ["a4"] }),
    /allowance/,
  );
  const later = await read("a", tomorrow);
  assert.equal(later.moves, 0);
  assert.deepEqual(later.main, saved.main);
});

void test("inactive rated players cannot be claimed or awarded from an open window", async () => {
  const { read, call, get, tables } = fixture();
  Object.assign(get("free0")!, { isActive: false, overallRating: 99 });
  await assert.rejects(
    call(claim, {
      ...(await read()).expected,
      playerId: "free0",
      tier: "reserve",
      windowId: null,
    }),
    /no longer active/,
  );
  assert.equal((await read()).adds, 0);
  await call(drop, { ...(await read()).expected, playerId: "a4" });
  const window = tables.waiverWindows![0]!;
  await call(
    claim,
    {
      ...(await read("b")).expected,
      playerId: "a4",
      tier: "reserve",
      windowId: window._id,
    },
    "b",
  );
  get("a4")!.isActive = false;
  assert.deepEqual(await call(openWaivers, {}), []);
  window.deadline = Date.now() - 1;
  await call(resolve, { windowId: window._id });
  assert.equal(get("a4")?.ownerId, null);
  assert.equal(tables.waiverBids![0]?.status, "invalid");
  assert.equal((await read("b")).adds, 0);
});

void test("a forward cannot replace a starting defenseman even with another forward spot open", async () => {
  const { read, call, get } = fixture();
  get("free0")!.nhlPos = ["C"];
  const before = await read();
  const request = {
    ...before.expected,
    playerId: "free0",
    tier: "main",
    windowId: null,
  };
  await assert.rejects(
    call(claim, { ...request, dropId: before.main[0] }),
    /legal opening or replacement/,
  );
  assert.equal((await read()).adds, 0);
  await call(claim, request);
  assert.ok((await read()).main.includes("free0"));
});

void test("free agents join immediately and a third pickup cannot spend a third add", async () => {
  const { read, call, get } = fixture();
  const add = async (playerId: string) =>
    call(claim, {
      ...(await read()).expected,
      playerId,
      tier: "reserve",
      windowId: null,
    });
  await add("free0");
  await add("free1");
  assert.equal(get("free0")?.ownerId, "ownera");
  assert.equal((await read()).adds, 2);
  await assert.rejects(add("free2"), /Both adds/);
  assert.equal(get("free2")?.ownerId, undefined);
});

void test("a release holds for 48 hours, then competing UFA bids yield exactly one winner and one conditional drop", async () => {
  const { read, call, get, scheduled, tables, tomorrow, sign } = fixture();
  sign("b4", 2);
  sign("c4", 2);
  await call(drop, { ...(await read()).expected, playerId: "a0" });
  const window = tables.waiverWindows![0]!;
  assert.equal(scheduled[0]! - Number(window.openedAt), 48 * 3600000);
  for (const team of ["b", "c"]) {
    const request = {
      ...(await read(team)).expected,
      playerId: "a0",
      dropId: team + "4",
      tier: "reserve",
      windowId: window._id,
    };
    await assert.rejects(
      call(claim, { ...request, windowId: null }, team),
      /Availability/,
    );
    await call(claim, request, team);
    assert.equal((await read(team, tomorrow)).reserved, 1);
    await assert.rejects(
      call(
        drop,
        { ...(await read(team)).expected, playerId: team + "4" },
        team,
      ),
      /committed/,
    );
  }
  assert.equal(get("contract-b4")!.expiryStatus, "RFA");
  assert.equal(get("contract-c4")!.expiryStatus, "RFA");
  const settle = () => call(resolve, { windowId: window._id });
  await settle();
  assert.equal(get("a0")?.ownerId, null);
  window.deadline = Date.now() - 1;
  get("w")!.endDate = "2000-01-01";
  get("next")!.startDate = leagueDay(new Date());
  await settle();
  await settle();
  const winner = String(window.winner);
  const loser = winner === "b" ? "c" : "b";
  assert.ok(["b", "c"].includes(winner));
  assert.equal(get("a0")?.ownerId, "owner" + winner);
  assert.equal(get(winner + "4")?.ownerId, null);
  assert.equal(get(loser + "4")?.ownerId, "owner" + loser);
  assert.equal(get("contract-" + winner + "4")!.capHit, 1875000);
  assert.equal(get("contract-" + loser + "4")!.expiryStatus, "RFA");
  assert.equal((await read(winner)).adds, 1);
  assert.equal(tables.bestBallTransactions!.at(-1)?.weekId, "next");
  assert.equal((await read(loser)).adds, 0);
  assert.equal(tables.waiverWindows!.length, 2);
});

void test("reserve drops accept a single binding bid, reserve both future adds and reopen unclaimed players", async () => {
  const { read, call, get, tables, tomorrow } = fixture();
  for (const i of [4, 5, 6]) {
    await call(drop, { ...(await read()).expected, playerId: "a" + i });
    const window = tables.waiverWindows!.at(-1)!;
    const bid = () =>
      read("b").then(({ expected }) =>
        call(
          claim,
          {
            ...expected,
            playerId: "a" + i,
            tier: "reserve",
            windowId: window._id,
          },
          "b",
        ),
      );
    if (i === 6) await assert.rejects(bid(), /Both adds/);
    else await bid();
  }
  assert.equal((await read("b", tomorrow)).reserved, 2);
  get("next")!.startDate = "2000-01-01";
  const [first, , third] = tables.waiverWindows!;
  for (const w of [first!, third!]) {
    w.deadline = Date.now() - 86400000;
    await call(resolve, { windowId: w._id });
  }
  assert.equal(get("a4")?.ownerId, "ownerb");
  assert.equal((await read("b")).adds, 0);
  assert.equal((await read("b", tomorrow)).adds, 1);
  assert.equal(get("a6")?.ownerId, null);
  await call(
    claim,
    {
      ...(await read("c")).expected,
      playerId: "a6",
      tier: "reserve",
      windowId: null,
    },
    "c",
  );
  assert.equal(get("a6")?.ownerId, "ownerc");
});

void test("the management day changes at 3am Toronto time in both DST seasons", () => {
  for (const [before, after] of [
    ["2026-12-21T07:59Z", "2026-12-21T08:00Z"],
    ["2026-04-06T06:59Z", "2026-04-06T07:00Z"],
  ] as const) {
    assert.notEqual(leagueDay(new Date(before)), leagueDay(new Date(after)));
    assert.equal(leagueDay(new Date(after)), after.slice(0, 10));
  }
});

void test("placement games cannot authorize moves or reserve future adds", async () => {
  const { read, call, get, tables } = fixture();
  const { expected } = await read();
  get("wa")!.gameType = "LT";
  assert.equal((await read()).weekId, null);
  await assert.rejects(call(drop, { ...expected, playerId: "a4" }), /changed/);
  await call(drop, { ...(await read("b")).expected, playerId: "b4" }, "b");
  get("nextc")!.gameType = "LT";
  await assert.rejects(
    call(
      claim,
      {
        ...(await read("c")).expected,
        playerId: "b4",
        tier: "reserve",
        windowId: tables.waiverWindows![0]!._id,
      },
      "c",
    ),
    /No scheduled matchup/,
  );
});

void test("only the owner may make a corrective drop with excess reserves", async () => {
  const { read, call, tables } = fixture();
  for (let i = 0; i < 5; i++)
    tables.players!.push({
      _id: "extra" + i,
      ownerId: "ownera",
      nhlPos: ["D"],
    });
  const before = await read();
  assert.equal(before.reserves.length, 9);
  const args = { ...before.expected, playerId: "extra4" };
  await assert.rejects(call(drop, args, "b"), /owner/);
  await call(drop, args);
  assert.equal((await read()).reserves.length, 8);
});

void test("pending bid details and reserved counts stay private to the owner", async () => {
  const { call, read, tables, tomorrow } = fixture();
  await call(drop, { ...(await read()).expected, playerId: "a4" });
  await call(
    claim,
    {
      ...(await read("b")).expected,
      playerId: "a4",
      windowId: tables.waiverWindows![0]!._id,
      tier: "reserve",
    },
    "b",
  );
  assert.equal((await read("b", tomorrow)).reserved, 1);
  const other = (await call(roster, { teamId: "b", day: tomorrow }, "c")) as {
    reserved: number;
    bids: unknown[];
    canEdit: boolean;
  };
  assert.equal(other.canEdit, false);
  assert.equal(other.reserved, 0);
  assert.deepEqual(other.bids, []);
});

void test("final-year drops require a configured following season and preserve the original salary", async () => {
  const { sign, year, put, read, call, get, tables } = fixture();
  const contract = sign("a4");
  const args = { ...(await read()).expected, playerId: "a4" };
  await assert.rejects(call(drop, args), /commissioner/);
  assert.equal(get("a4")!.ownerId, "ownera");
  assert.equal(tables.waiverWindows, undefined);
  assert.equal(contract.expiryStatus, "RFA");
  const end = Date.UTC(year + 1, 3, 19);
  put("seasons", "following", { year: String(year + 1), endDate: end });
  await call(drop, args);
  assert.equal(contract.expiryStatus, "Buyout");
  assert.equal(contract.expiryDate, Date.parse(leagueDay()));
  assert.equal(contract.capHitEndDate, end);
  assert.equal(contract.ownerId, "ownera");
  assert.equal(contract.contractSalary, 3750000);
  assert.equal(contract.capHit, 1875000);
});

void test("immediate replacements retain multi-year cap dates and leave earlier buyouts alone", async () => {
  const { sign, put, read, call } = fixture();
  const contract = sign("a4", 3);
  const end = contract.capHitEndDate;
  const old = put("contracts", "old", {
    ...contract,
    _id: "old",
    expiryStatus: "Buyout",
    ownerId: "ownerb",
    capHit: 500000,
  });
  await call(claim, {
    ...(await read()).expected,
    playerId: "free0",
    dropId: "a4",
    tier: "reserve",
    windowId: null,
  });
  assert.equal(contract.capHitEndDate, end);
  assert.equal(contract.capHit, 1875000);
  assert.equal(old.capHit, 500000);
});

void test("a conditional drop that becomes unsafe invalidates the bid without stranding the draw", async () => {
  const { sign, read, call, get, tables } = fixture();
  const contract = sign("b4", 2);
  await call(drop, { ...(await read()).expected, playerId: "a4" });
  const window = tables.waiverWindows![0]!;
  await call(
    claim,
    {
      ...(await read("b")).expected,
      playerId: "a4",
      tier: "reserve",
      dropId: "b4",
      windowId: window._id,
    },
    "b",
  );
  contract.contractSalary = null;
  window.deadline = Date.now() - 1;
  get("w")!.endDate = "2000-01-01";
  get("next")!.startDate = leagueDay();
  await call(resolve, { windowId: window._id });
  assert.equal(tables.waiverBids![0]!.status, "invalid");
  assert.equal(window.open, false);
  assert.equal(contract.expiryStatus, "RFA");
  assert.equal(get("b4")!.ownerId, "ownerb");
  assert.equal(get("a4")!.ownerId, null);
});
