import { marketPolicy } from "../src/lib/config/market";
import assert from "node:assert/strict";
import test from "node:test";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";
import { addPlayer, pool } from "./waivers";

function setup() {
  const f = mutationFixture();
  f.put("owners", "a", { isActive: true });
  f.put("authUsers", "usera", {
    role: "owner",
    ownerId: "a",
    status: "active",
  });
  f.put("franchises", "fa", {
    ownerId: "a",
    name: "Team A",
    abbr: "TMA",
    isActive: true,
  });
  f.put("seasons", "s1", {
    name: "2026-27",
    isActive: true,
    nhlOnly: false,
    startDate: Date.UTC(2000, 0, 1),
    endDate: Date.UTC(2099, 11, 31),
  });
  f.put("teams", "ta", {
    seasonId: "s1",
    franchiseId: "fa",
  });
  f.put("players", "free1", {
    fullName: "Free Agent One",
    posGroup: "F",
    nhlPos: ["C"],
    nhlTeam: ["TOR"],
    isActive: true,
    overallRating: 72.5,
    overallRk: 95,
    ownerId: null,
    gshlTeamId: null,
  });
  f.put("players", "rostered", {
    fullName: "Rostered Player",
    posGroup: "D",
    nhlPos: ["D"],
    nhlTeam: ["COL"],
    isActive: true,
    overallRating: 88,
    ownerId: "a",
    gshlTeamId: "ta",
  });
  f.put("players", "inactive", {
    fullName: "Retired Player",
    posGroup: "F",
    nhlPos: ["LW"],
    nhlTeam: [],
    isActive: false,
    ownerId: null,
    gshlTeamId: null,
  });
  f.signIn("usera");
  return f;
}

void test("Yahoo waivers stay visible without allowing claims", async () => {
  const f = setup();
  const result = await invokeMutation(pool, f.ctx, { seasonId: "s1" });
  assert.equal(result.canAdd, false);
  assert.deepEqual(
    result.players.map((p) => p.playerId),
    ["free1"],
  );
  await assert.rejects(
    invokeMutation(addPlayer, f.ctx, { seasonId: "s1", playerId: "free1" }),
    /Yahoo Fantasy/,
  );
  assert.equal(f.get("free1")?.ownerId, null);
});

void test("waiver pool returns only active unrostered players and addPlayer assigns to viewer team", async (t) => {
  t.mock.method(marketPolicy, "usesYahoo", () => false);
  const f = setup();
  const initial = await invokeMutation(pool, f.ctx, { seasonId: "s1" });
  assert.equal(initial.canAdd, true);
  assert.equal(initial.viewerTeamName, "Team A");
  assert.deepEqual(
    initial.players.map((p) => p.playerId),
    ["free1"],
  );

  const added = await invokeMutation(addPlayer, f.ctx, {
    seasonId: "s1",
    playerId: "free1",
  });
  assert.deepEqual(added, {
    playerId: "free1",
    fullName: "Free Agent One",
    teamName: "Team A",
  });

  const updatedPlayer = f.rows("players").find((p) => p._id === "free1");
  assert.equal(updatedPlayer?.ownerId, "a");
  assert.equal(updatedPlayer?.gshlTeamId, "ta");
  assert.equal(updatedPlayer?.lineupPos, "BN");

  const after = await invokeMutation(pool, f.ctx, { seasonId: "s1" });
  assert.equal(after.players.length, 0);

  await assert.rejects(
    invokeMutation(addPlayer, f.ctx, { seasonId: "s1", playerId: "free1" }),
    /already on an active roster/,
  );
  await assert.rejects(
    invokeMutation(addPlayer, f.ctx, { seasonId: "s1", playerId: "inactive" }),
    /not active/,
  );
});

void test("inactive franchises cannot browse or claim waiver players", async (t) => {
  t.mock.method(marketPolicy, "usesYahoo", () => false);
  const f = setup();
  f.put("franchises", "fa", { ownerId: "a", isActive: false });
  await assert.rejects(
    invokeMutation(pool, f.ctx, { seasonId: "s1" }),
    /Forbidden/,
  );
  await assert.rejects(
    invokeMutation(addPlayer, f.ctx, { seasonId: "s1", playerId: "free1" }),
    /Forbidden/,
  );
});

void test("waivers reject inactive, NHL-only and out-of-window seasons even with a team", async (t) => {
  t.mock.method(marketPolicy, "usesYahoo", () => false);
  for (const change of [
    { isActive: false },
    { nhlOnly: true },
    { startDate: "2100-01-01" },
    { endDate: "2001-01-01" },
  ]) {
    const f = setup();
    Object.assign(f.get("s1")!, change);
    const result = await invokeMutation(pool, f.ctx, { seasonId: "s1" });
    assert.equal(result.canAdd, false);
    assert.deepEqual(result.players, []);
    await assert.rejects(
      invokeMutation(addPlayer, f.ctx, { seasonId: "s1", playerId: "free1" }),
      /closed/,
    );
    assert.equal(f.get("free1")?.ownerId, null);
  }
});
