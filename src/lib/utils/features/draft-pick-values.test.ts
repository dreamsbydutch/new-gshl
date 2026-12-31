import assert from "node:assert/strict";
import test from "node:test";
import type { Contract } from "@gshl-types";
import {
  buildPickValues,
  draftAvailability,
  draftClassStrength,
  eliteDraftReturns,
  forecastSigningSlots,
  playingPoints,
  signingTerms,
} from "./draft-pick-values";

void test("each additional year of age can only lower projected playing points", () => {
  for (const horizon of [1, 2, 3]) {
    for (let grade = 40; grade <= 100; grade += 0.5) {
      for (let age = 18; age < 42; age++) {
        assert.ok(
          playingPoints(grade, age + 1, horizon) <=
            playingPoints(grade, age, horizon),
        );
      }
    }
  }
});

void test("exact age separates players a broad age band would tie", () => {
  for (const horizon of [1, 2, 3]) {
    assert.ok(playingPoints(89, 38, horizon) < playingPoints(89, 32, horizon));
    assert.ok(playingPoints(89, 32, horizon) < playingPoints(89, 29, horizon));
  }
  assert.ok(signingTerms(81, 38)[0]! > signingTerms(81, 32)[0]!);
});

void test("keepers and signing slots are excluded while completed picks retain their place in the pool", () => {
  const picks = [
    { round: "1", pick: "1", isSigning: false, playerId: "drafted" },
    { round: "1", pick: "2", isSigning: true, playerId: "signed" },
    { round: "1", pick: "3", isSigning: false },
  ];
  const available = [
    { id: "next", overallRating: 80 },
    { id: "replacement", overallRating: 40 },
  ];
  const players = [
    ...available,
    { id: "drafted", overallRating: 100 },
    { id: "signed", overallRating: 120 },
    { id: "keeper", overallRating: 130 },
  ];
  assert.deepEqual(
    buildPickValues(picks, available, players).map((row) => row.points),
    [1074, 526],
  );
  assert.deepEqual(
    buildPickValues(picks, [], []).map((row) => row.points),
    [633, 33],
  );
});

void test("the pool sets the endpoints and the historical curve prices the middle", () => {
  const picks = Array.from({ length: 20 }, (_, i) => ({
    round: "1",
    pick: String(i + 1),
    isSigning: false,
  }));
  const players = Array.from({ length: 21 }, (_, i) => ({
    id: String(i),
    overallRating: 100 - i * 2,
  }));
  const chart = (pool: typeof players) =>
    buildPickValues(picks, pool, pool).map((row) => row.points);
  const original = chart(players);
  const history = buildPickValues(picks, [], []);
  // The opening decile underperformed the contract-era trend.
  assert.ok(history[1]!.points < history[1]!.trendPoints);
  assert.ok(history[5]!.points < history[5]!.trendPoints);
  assert.equal(history[8]!.points, history[7]!.points);
  assert.ok(
    history.every(
      (row, index) => !index || row.points <= history[index - 1]!.points,
    ),
  );
  const change = (index: number, delta: number) =>
    players.map((p, i) =>
      i === index ? { ...p, overallRating: p.overallRating + delta } : p,
    );
  assert.ok(chart(change(8, 1))[8]! >= original[8]!);
  const strongerTop = chart(change(0, 20));
  assert.ok(strongerTop[8]! > original[8]!);
  assert.equal(strongerTop.at(-1), original.at(-1));
  const deeperClass = chart(change(19, 1));
  assert.equal(deeperClass[0], original[0]);
  assert.ok(deeperClass.at(-1)! > original.at(-1)!);
});
void test("an expiring second contract enters the pool at full weight and an eligible renewal enters probabilistically", () => {
  const player = {
    id: "p",
    age: 24,
    overallRating: 87,
    ownerId: "owner",
    isSignable: true,
    isResignable: "RFA" as const,
  };
  const deal = {
    contractType: ["STANDARD"],
    playerId: "p",
    expiryDate: "2027-04-19",
    expiryStatus: "RFA",
  } as Contract;
  const weight = (status: typeof deal.expiryStatus) =>
    draftAvailability(
      "2027-10-07",
      [player],
      [{ ...deal, expiryStatus: status }],
    ).get("p")!;
  assert.equal(weight("UFA"), 1);
  const later = draftAvailability(
    "2028-10-07",
    [player],
    [{ ...deal, expiryStatus: "UFA" }],
    "2027-10-07",
  ).get("p")!;
  assert.ok(later > 0 && later < 1);
  assert.ok(weight("RFA") > 0 && weight("RFA") < 1);
});

void test("elite returns outweigh stale signing reservations and have a five-percent chance to repeat", () => {
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    overallRating: 90 - i,
    age: 27,
  }));
  const contracts = players.map(
    (p) =>
      ({
        playerId: p.id,
        contractType: ["EXTENSION"],
        expiryStatus: "UFA",
        startDate: "2024-09-01",
        expiryDate: "2027-04-19",
      }) as Contract,
  );
  const future = contracts.map((c) => ({ ...c, expiryDate: "2030-04-19" }));
  const deep = players.map((p) => ({ ...p, overallRating: 89 }));
  assert.equal(eliteDraftReturns("2030-10-07", deep, future).size, 8);
  assert.equal(
    eliteDraftReturns(
      "2030-10-07",
      players.map((p) => ({ ...p, overallRating: 60 })),
      future,
    ).size,
    0,
  );
  const stale = { round: "15", pick: "", isSigning: true, playerId: "0" };
  assert.equal(
    forecastSigningSlots([stale], "2027-10-07", contracts)[0]!.playerId,
    null,
  );
  assert.equal(stale.playerId, "0");
  const held = {
    ...contracts[0]!,
    startDate: "2027-09-01",
    expiryDate: "2029-04-19",
  };
  assert.deepEqual(
    forecastSigningSlots([stale], "2027-10-07", [...contracts, held]),
    [stale],
  );
  const later = draftAvailability(
    "2028-10-07",
    players,
    contracts,
    "2027-10-07",
  );
  assert.deepEqual(
    players.slice(0, 7).map((p) => later.get(p.id)),
    Array<number>(7).fill(1 - 0.95),
  );
  assert.ok(later.get("7")! > 0.05);
  assert.equal(draftAvailability("2027-10-07", players, contracts).get("0"), 1);
  assert.equal(
    draftAvailability(
      "2028-10-07",
      players,
      [...contracts, held],
      "2027-10-07",
    ).get("0"),
    0,
  );
});
void test("a drafting franchise gets the surplus of the elite signing rights once across early picks", () => {
  const picks = Array.from({ length: 30 }, (_, i) => ({
    pick: String(i + 1),
    round: "1",
    isSigning: false,
  }));
  const pool = Array.from({ length: 40 }, (_, i) => ({
    id: String(i),
    overallRating: 95 - i,
    salary: 10e6,
    age: 27,
  }));
  const elite = new Set(["0", "1"]);
  const chart = (players: typeof pool, ids: Set<string>) =>
    buildPickValues(picks, players, players, new Map(), 1, ids).map(
      (r) => r.points,
    );
  const ordinary = chart(pool, new Set()),
    special = chart(pool, elite);
  const bonus = special.map((v, i) => v - ordinary[i]!);
  assert.ok(bonus[0]! > 0 && bonus[1]! > 0 && bonus[2]! > 0);
  assert.ok(bonus[3]! > 0);
  assert.ok(
    bonus.slice(0, 3).reduce((a, b) => a + b, 0) >
      bonus.slice(-3).reduce((a, b) => a + b, 0),
  );
  assert.ok(
    chart(
      pool.map((p) => ({ ...p, salary: 1e9 })),
      elite,
    )[0]! < special[0]!,
  );
});
void test("selection odds respond to gaps, split ties, and remove the actual choice from later slots", () => {
  const picks = [
    { round: "1", pick: "1", isSigning: false },
    { round: "1", pick: "2", isSigning: false },
  ];
  const pool = [
    { id: "a", overallRating: 85 },
    { id: "b", overallRating: 85 },
    { id: "c", overallRating: 35 },
  ];
  const forecast = (players: typeof pool, slots: typeof picks = picks) =>
    buildPickValues(slots, players, players);
  const tied = forecast(pool);
  assert.ok(tied[0]!.favorite!.probability < 0.56);
  assert.deepEqual(forecast([...pool].reverse()), tied);
  const clear = pool.map((p) =>
    p.id === "a" ? { ...p, overallRating: 95 } : p,
  );
  const ordered = forecast(clear);
  assert.equal(ordered[0]!.favorite!.id, "a");
  assert.ok(Math.abs(ordered[0]!.favorite!.probability - 0.91) < 0.04);
  const laterRound = buildPickValues(
    picks.map((p) => ({ ...p, round: "2" })),
    clear,
    clear,
  );
  assert.ok(Math.abs(laterRound[0]!.favorite!.probability - 0.78) < 0.04);
  assert.equal(ordered[1]!.favorite!.id, "b");
  const taken = buildPickValues(
    [{ ...picks[0]!, playerId: "b" }, picks[1]!],
    clear,
    clear,
  );
  assert.equal(taken[1]!.favorite!.id, "a");
  assert.equal(taken[1]!.favorite!.probability, 1);
  const withheld = buildPickValues(
    picks,
    clear,
    clear,
    new Map([
      ["a", 0],
      ["c", 1],
      ["b", 1],
    ]),
  );
  assert.ok(withheld.every((row) => row.favorite?.id !== "a"));
});

void test("the opening fit applies to picks one through three within round one", () => {
  const pool = [
    { id: "leading", overallRating: 85 },
    { id: "trailing", overallRating: 80 },
    { id: "depth", overallRating: 35 },
  ];
  function favorite(pick: number, round = "1") {
    return buildPickValues(
      [{ pick: String(pick), round, isSigning: false }],
      pool,
      pool,
    )[0]!.favorite!.probability;
  }
  assert.equal(favorite(1), favorite(3));
  assert.ok(favorite(3) > favorite(4));
  assert.equal(favorite(4), favorite(12));
  assert.ok(favorite(4) > favorite(15, "2"));
});

void test("the exceptional opening premium requires a positive gap over the best ordinary player", () => {
  const pool = [
    { id: "star", overallRating: 88 },
    { id: "other", overallRating: 82 },
    { id: "depth", overallRating: 75 },
  ];
  const row = (pick: string, rights?: string) =>
    buildPickValues(
      [{ pick, round: "1", isSigning: false }],
      pool,
      pool,
      new Map(),
      1,
      new Set(rights ? [rights] : []),
    )[0]!;
  assert.ok(
    row("1", "star").eliteSelectionProbability! >
      row("1").favorite!.probability,
  );
  assert.equal(
    row("1", "other").favorite!.probability,
    row("1").favorite!.probability,
  );
  assert.equal(
    row("4", "star").favorite!.probability,
    row("4").favorite!.probability,
  );
  assert.equal(row("1").eliteSelectionProbability, undefined);
});

void test("zero probability candidates cannot shift other players' simulated prices", () => {
  const players = Array.from({ length: 21 }, (_, i) => ({
    id: "p" + i,
    age: 25,
    overallRating: 96 - i,
  }));
  const picks = Array.from({ length: 10 }, (_, i) => ({
    pick: String(i + 1),
    round: "1",
    isSigning: false,
  }));
  const odds = new Map([["p0", 0]]);
  assert.deepEqual(
    buildPickValues(picks, players, players, odds),
    buildPickValues(picks, players.slice(1), players, odds),
  );
});

void test("open depth drives outcomes while class strength responds to the available pool", () => {
  const picks = Array.from({ length: 20 }, (_, i) => ({
    pick: String(i + 1),
    round: "1",
    isSigning: i === 2,
  }));
  const pool = Array.from({ length: 25 }, (_, i) => ({
    id: String(i),
    overallRating: 90 - i,
    age: 25,
  }));
  const history = buildPickValues(picks, [], []);
  assert.equal(draftClassStrength(history), null);
  assert.equal(history[0]!.keeperProbability, undefined);
  assert.equal(history.length, 19);
  assert.equal(history[0]!.expectedImpact.toFixed(1), "73.6");
  assert.equal(history[0]!.eliteImpactRate.toFixed(2), "0.46");
  const chart = buildPickValues(picks, pool, pool);
  assert.ok(draftClassStrength(chart)!.index > 100);
  assert.ok(draftClassStrength(chart)!.drop > 0);
  for (const [i, r] of chart.entries()) {
    assert.equal(r.expectedImpact, history[i]!.expectedImpact);
    assert.ok(!i || r.expectedImpact < chart[i - 1]!.expectedImpact);
    assert.ok(
      r.impactLow <= r.impactHigh &&
        r.keeperProbability! >= 0 &&
        r.keeperProbability! <= 1,
    );
  }
});
