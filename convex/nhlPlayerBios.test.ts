import assert from "node:assert/strict";
import test from "node:test";
import {
  needsLandingBioFallback,
  parseNhlLandingBio,
  parseNhlRosterPlayers,
  parseStandingsTeamAbbrs,
  planNhlPlayerBioPatch,
} from "./lib/nhlPlayerBioSync";
import { applyBioBatch } from "./nhlPlayerBios";
import { provisionIdentity } from "./nightlyNhlStats";
import {
  invokeMutation,
  mutationFixture,
} from "../tools/testing/convexMutationFixture";

void test("parseStandingsTeamAbbrs extracts unique sorted NHL team abbreviations", () => {
  const abbrs = parseStandingsTeamAbbrs({
    standings: [
      { teamAbbrev: { default: "nyr" } },
      { teamAbbrev: { default: "BOS" } },
      { teamAbbrev: { default: "NYR" } },
      { teamAbbrev: { default: "" } },
    ],
  });
  assert.deepEqual(abbrs, ["BOS", "NYR"]);
});

void test("parseNhlRosterPlayers maps forwards, defensemen, and goalies", () => {
  const players = parseNhlRosterPlayers("NYR", {
    forwards: [],
    defensemen: [],
    goalies: [
      {
        id: 8482193,
        sweaterNumber: 33,
        shootsCatches: "L",
        heightInInches: 73,
        weightInPounds: 182,
        birthDate: "2002-06-07",
        birthCountry: "CAN",
      },
    ],
  });
  assert.equal(players.length, 1);
  assert.deepEqual(players[0], {
    nhlApiId: "8482193",
    teamAbbr: "NYR",
    jerseyNum: 33,
    height: "6' 1",
    weight: 182,
    handedness: "L",
    country: "CAN",
    birthDate: "2002-06-07",
    onActiveRoster: true,
  });
});

void test("planNhlPlayerBioPatch updates missing/stale bio fields without touching ownership or contracts", () => {
  const nowMs = Date.parse("2026-12-20T10:00:00.000Z");
  const patch = planNhlPlayerBioPatch(
    {
      _id: "p1",
      nhlApiId: "8482193",
      nhlTeam: [],
      jerseyNum: null,
      height: "6' 0",
      weight: 172,
      handedness: null,
      country: "CAN",
      birthday: "2002-06-07",
      age: 24,
      isActive: true,
    },
    {
      nhlApiId: "8482193",
      teamAbbr: "NYR",
      jerseyNum: 33,
      height: "6' 1",
      weight: 182,
      handedness: "L",
      country: "CAN",
      birthDate: "2002-06-07",
      onActiveRoster: true,
    },
    nowMs,
  );
  assert.deepEqual(patch, {
    nhlTeam: ["NYR"],
    jerseyNum: 33,
    height: "6' 1",
    weight: 182,
    handedness: "L",
  });

  // Already up-to-date player produces an empty patch (idempotent).
  const noop = planNhlPlayerBioPatch(
    {
      _id: "p1",
      nhlApiId: "8482193",
      nhlTeam: ["NYR"],
      jerseyNum: 33,
      height: "6' 1",
      weight: 182,
      handedness: "L",
      country: "CAN",
      birthday: Date.parse("2002-06-07T00:00:00.000Z"),
      age: 24,
      isActive: true,
    },
    {
      nhlApiId: "8482193",
      teamAbbr: "NYR",
      jerseyNum: 33,
      height: "6' 1",
      weight: 182,
      handedness: "L",
      country: "CAN",
      birthDate: "2002-06-07",
      onActiveRoster: true,
    },
    nowMs,
  );
  assert.deepEqual(noop, {});
});

void test("parseNhlLandingBio falls back to latest stat team when currentTeamAbbrev is absent", () => {
  const bio = parseNhlLandingBio(
    {
      playerId: 8483787,
      isActive: true,
      sweaterNumber: 71,
      shootsCatches: "R",
      heightInInches: 71,
      weightInPounds: 185,
      birthDate: "2004-07-01",
      birthCountry: "USA",
    },
    "PHI",
  );
  assert.equal(bio?.teamAbbr, "PHI");
  assert.equal(bio?.height, "5' 11");
});

void test("needsLandingBioFallback detects empty team, traded team mismatch, and missing bio fields", () => {
  assert.equal(
    needsLandingBioFallback(
      {
        _id: "p1",
        nhlTeam: [],
        jerseyNum: 33,
        height: "6' 1",
        weight: 182,
        handedness: "L",
        country: "CAN",
      },
      "NYR",
    ),
    true,
  );
  assert.equal(
    needsLandingBioFallback(
      {
        _id: "p2",
        nhlTeam: ["WPG"],
        jerseyNum: 37,
        height: "6' 4",
        weight: 207,
        handedness: "L",
        country: "USA",
      },
      "NJD",
    ),
    true,
  );
  assert.equal(
    needsLandingBioFallback(
      {
        _id: "p3",
        nhlTeam: ["NYR"],
        jerseyNum: 33,
        height: "6' 1",
        weight: 182,
        handedness: "L",
        country: "CAN",
      },
      "NYR",
    ),
    false,
  );
});

void test("applyBioBatch supports dry-run, applies diffed updates, and skips unmatched or ambiguous NHL IDs", async () => {
  const f = mutationFixture();
  f.put("players", "garand", {
    fullName: "Dylan Garand",
    nhlApiId: "8482193",
    nhlTeam: [],
    jerseyNum: null,
    handedness: null,
    height: "6' 0",
    weight: 172,
    country: "CAN",
    birthday: "2002-06-07",
    age: 24,
    isActive: true,
    ownerId: "owner-1",
    salary: 8250000,
    nhlPos: ["G"],
  });
  f.put("players", "dup1", { fullName: "Dup One", nhlApiId: "9999999" });
  f.put("players", "dup2", { fullName: "Dup Two", nhlApiId: "9999999" });

  const nowMs = Date.parse("2026-12-20T10:00:00.000Z");
  const records = [
    {
      nhlApiId: "8482193",
      teamAbbr: "NYR",
      jerseyNum: 33,
      height: "6' 1",
      weight: 182,
      handedness: "L" as const,
      country: "CAN",
      birthDate: "2002-06-07",
      onActiveRoster: true,
    },
    {
      nhlApiId: "9999999",
      teamAbbr: "TOR",
      jerseyNum: 10,
      height: "6' 0",
      weight: 190,
      handedness: "L" as const,
      country: "CAN",
      birthDate: "2000-01-01",
      onActiveRoster: true,
    },
    {
      nhlApiId: "1111111",
      teamAbbr: "BOS",
      jerseyNum: 1,
      height: "6' 2",
      weight: 200,
      handedness: "R" as const,
      country: "USA",
      birthDate: "1999-01-01",
      onActiveRoster: true,
    },
  ];

  const before = structuredClone(f.rows("players"));
  const dry = (await invokeMutation(applyBioBatch, f.ctx, {
    records,
    nowMs,
    apply: false,
  })) as {
    matched: number;
    updated: number;
    unmatched: number;
    ambiguous: number;
  };
  assert.deepEqual(
    [dry.matched, dry.updated, dry.unmatched, dry.ambiguous],
    [1, 1, 1, 1],
  );
  assert.deepEqual(f.rows("players"), before);

  await invokeMutation(applyBioBatch, f.ctx, { records, nowMs, apply: true });
  const updatedGarand = f.get("garand")!;
  assert.deepEqual(updatedGarand.nhlTeam, ["NYR"]);
  assert.equal(updatedGarand.jerseyNum, 33);
  assert.equal(updatedGarand.height, "6' 1");
  assert.equal(updatedGarand.weight, 182);
  assert.equal(updatedGarand.handedness, "L");
  assert.equal(updatedGarand.ownerId, "owner-1");
  assert.equal(updatedGarand.salary, 8250000);
  assert.equal(updatedGarand.updatedAt, nowMs);

  const repeat = (await invokeMutation(applyBioBatch, f.ctx, {
    records,
    nowMs,
    apply: true,
  })) as { updated: number; unchanged: number };
  assert.deepEqual([repeat.updated, repeat.unchanged], [0, 1]);
});

void test("provisionIdentity populates optional NHL bio fields when creating a new debutant", async () => {
  process.env.CONVEX_SERVER_SECRET = "bio-identity-test";
  const f = mutationFixture();
  const result = (await invokeMutation(provisionIdentity, f.ctx, {
    serverSecret: "bio-identity-test",
    official: {
      nhlPlayerId: 8483787,
      firstName: "Cole",
      lastName: "Knuble",
      birthDate: "2004-07-01",
      position: "C",
      teamAbbr: "PHI",
      jerseyNum: 71,
      heightInInches: 71,
      weightInPounds: 185,
      handedness: "R",
      country: "USA",
      sourceUrl: "https://api-web.nhle.com/v1/player/8483787/landing",
      sourceFetchedAt: Date.now(),
      sourceSha256: "b".repeat(64),
    },
    expectedPlayerPopulation: [],
    apply: true,
  })) as { action: string; playerId: string };
  assert.equal(result.action, "create");
  const created = f.get(result.playerId)!;
  assert.deepEqual(created.nhlTeam, ["PHI"]);
  assert.equal(created.jerseyNum, 71);
  assert.equal(created.height, "5' 11");
  assert.equal(created.weight, 185);
  assert.equal(created.handedness, "R");
  assert.equal(created.country, "USA");
  assert.equal(typeof created.age, "number");
});
