import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { queueOddsRefresh } from "./lib/ufaBidOdds";
import { publicState, refreshOdds } from "./ufa";

type Fixture = ReturnType<typeof mutationFixture>;
type State = {
  oddsByGroup: Record<string, { offerId: string; probability: number }[]>;
};

function market() {
  const f = mutationFixture();
  [2025, 2026, 2027, 2028].forEach((year) =>
    f.put("seasons", `s${year}`, { year }),
  );
  for (const id of ["a", "b"]) {
    f.put("franchises", `f-${id}`, { ownerId: id });
    f.put("teams", `t-${id}`, { franchiseId: `f-${id}`, seasonId: "s2026" });
  }
  f.put("players", "target", {
    isActive: true,
    posGroup: "F",
    overallRating: 90,
  });
  f.put("players", "star", {
    isActive: true,
    posGroup: "D",
    overallRating: 95,
  });
  f.put("players", "depth", {
    isActive: true,
    posGroup: "F",
    overallRating: 10,
  });
  f.put("ufaOfferGroups", "group", {
    playerId: "target",
    seasonId: "s2026",
    status: "open",
  });
  bid(f, "a");
  bid(f, "b");
  return f;
}

function bid(f: Fixture, id: string) {
  f.put("ufaOffers", `bid-${id}`, {
    groupId: "group",
    ownerId: id,
    franchiseId: `f-${id}`,
    contractLength: 2,
    status: "pending",
  });
}

const refresh = (f: Fixture) => invokeMutation(refreshOdds, f.ctx, {});
const read = async (f: Fixture): Promise<State> => {
  const state: unknown = await invokeMutation(publicState as never, f.ctx, {});
  return state as State;
};

/** Names every table read, so a stored answer can be told from a fresh one. */
function tablesRead(f: Fixture) {
  const seen = new Set<string>();
  const db = f.ctx.db as unknown as { query: (table: string) => unknown };
  const query = db.query;
  db.query = (table) => {
    seen.add(table);
    return query(table);
  };
  return seen;
}

void test("odds are saved on every bid and read back without recalculating", async () => {
  const f = market();
  assert.equal(await refresh(f), 2);
  const saved = ["bid-a", "bid-b"].map((id) => Number(f.get(id)?.odds));
  assert.ok(Math.abs(saved[0]! + saved[1]! - 1) < 1e-9);

  const seen = tablesRead(f);
  const { oddsByGroup } = await read(f);
  assert.deepEqual(oddsByGroup.group, [
    { offerId: "bid-a", probability: saved[0] },
    { offerId: "bid-b", probability: saved[1] },
  ]);
  for (const table of ["players", "matchups", "contracts", "draftPicks"])
    assert.equal(seen.has(table), false, table);
});

void test("only bids whose odds moved are written again", async () => {
  const f = market();
  await refresh(f);
  assert.equal(await refresh(f), 0);
  const before = f.get("bid-a")?.odds;
  f.put("contracts", "signing", {
    ownerId: "a",
    playerId: "star",
    seasonId: "s2026",
    contractLength: 1,
  });
  assert.equal(await refresh(f), 2);
  assert.notEqual(f.get("bid-a")?.odds, before);
});

void test("a bid without saved odds still shows correct ones", async () => {
  const f = market();
  f.put("ufaOffers", "bid-a", { ...f.get("bid-a"), odds: 1 });
  const shown = (await read(f)).oddsByGroup.group;
  await refresh(f);
  assert.deepEqual(
    shown?.map((entry) => entry.probability),
    ["bid-a", "bid-b"].map((id) => f.get(id)?.odds),
  );
});

void test("a refresh is queued only while bids are open", async () => {
  const f = market();
  await queueOddsRefresh(f.ctx);
  assert.equal(f.scheduled.length, 1);
  f.put("ufaOfferGroups", "group", {
    ...f.get("group"),
    status: "resolved",
  });
  await queueOddsRefresh(f.ctx);
  assert.equal(f.scheduled.length, 1);
  assert.equal(await refresh(f), 0);
});
