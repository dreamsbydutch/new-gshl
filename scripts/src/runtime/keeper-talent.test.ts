import test from "node:test";
import assert from "node:assert/strict";
import {
  keeperBoard,
  gamesAvailable,
  workload,
  keeperValue,
  skaterStarts,
  forwardMarket,
  outcome,
  goalieRealizedShare,
  type KeeperSource,
} from "./keeper-talent";
import { nhlSeasonValue } from "./fantasy-market";
import { keeperChanges } from "../integrations/data/keeper-publication";

test("workload uses comparable seasons and traded players use league elapsed games", () => {
  const games = { A: 31, B: 29 };
  assert.equal(gamesAvailable(["A", "B"], games, 30), 30);
  assert.equal(gamesAvailable(["B"], games, 30), 29);
  assert.equal(gamesAvailable([], games, 30), 30);
  const row = example().lines[13];
  assert.deepEqual(
    workload([{ ...row, GP: 15 }], 30),
    workload([{ ...row, GP: 41 }], 82),
  );
});

test("immediate value is protected while breakouts earn future credit", () => {
  assert.equal(keeperValue([1, 0, 0]), 0.9);
  assert.ok(Math.abs(keeperValue([1, 2, 3]) - 1.32) < 1e-12);
  assert.ok(Math.abs(keeperValue([100, 80, 60]) - 93.6) < 1e-12);
  assert.throws(() => keeperValue([1, 2]));
  assert.throws(() => keeperValue([1, 2, NaN]));
});
test("two centers plus utility can use an extra wing, without duplicating a starter", () => {
  assert.equal(skaterStarts([1, 1, 1, 1], 3), 6);
  assert.equal(skaterStarts([1, 1, 1, 3], 3), 7);
  assert.equal(skaterStarts([7, 7, 7, 7, 7, 7, 7], 4), 10);
  assert.equal(skaterStarts([7], 0), 1);
  const pool = Array.from({ length: 220 }, (_, i) => ({
    bits: [1, 1, 1, 2, 4, 6, 7][i % 7],
    value: 1 - i / 300,
  }));
  const market = forwardMarket(pool);
  assert.equal(market[1].flex, 0);
  assert.ok(market[3].flex > 0 && market[3].flex <= 0.05);
  assert.ok(market[6].flex <= 0.03 && market[7].flex <= 0.07);
  assert.ok(market.every((m) => Math.abs(m.scarcity) <= 0.03));
  assert.deepEqual(forwardMarket(pool.reverse()), market);
});
function example(): KeeperSource {
  const s: KeeperSource = {
    year: 2027,
    seasonId: "now",
    games: Object.fromEntries(
      Array.from({ length: 32 }, (_, i) => [String(i), 30]),
    ),
    players: [],
    lines: [],
  };
  for (let i = 0; i < 270; i++) {
    const posGroup = i < 210 ? "F" : i < 240 ? "D" : "G",
      playerId = "p" + i;
    s.players.push({
      _id: playerId,
      isActive: i > 0,
      nhlPos: [posGroup === "F" ? ["C", "LW", "RW"][i % 3] : posGroup],
      posGroup,
    });
    for (let year = 2014; year <= 2027; year++) {
      const GP = year === 2027 ? 28 : 68;
      s.lines.push({
        _id: year + playerId,
        playerId,
        year,
        seasonId: year === 2027 ? "now" : String(3000 - year),
        posGroup,
        GP,
        nhlTeam: ["0"],
        age: 22 + (i % 12),
        TOI: GP * 17,
        G: i % 20,
        A: i % 30,
        P: (i % 20) + (i % 30),
        PPP: i % 15,
        HIT: 50,
        BLK: 20,
        SOG: 110,
        SV: 700,
        SA: 780,
        W: 12,
        GA: 80,
        seasonRating: 48 + (i % 35),
      });
    }
  }
  s.players.push({ _id: "new", posGroup: "F", isActive: true });
  return s;
}
test("full NHL cohort, no current-grade leakage, ties, missing evidence and salary immutability", () => {
  const s = example(),
    first = keeperBoard(s);
  assert.equal(first.length, 271);
  assert.equal(first.at(-1)?.overallRating, null);
  assert.equal(first.at(-1)?.salary, 1e6);
  assert.equal(first[0].salary, 1e7);
  assert.ok(first.every((r, i) => !i || r.salary <= first[i - 1].salary));
  assert.equal(first.filter((x) => x.lineId).length, 270);
  for (const line of s.lines) {
    line.salary = 5e6;
    line.overallRating = 25;
    // Published season grades can change scale without moving a price.
    line.seasonRating = 100;
  }
  const changes = keeperChanges(s);
  assert.deepEqual(
    changes.map(({ next: { salary, overallRating, overallRk } }) => ({
      salary,
      overallRating,
      overallRk,
    })),
    first.map(({ salary, overallRating, overallRk }) => ({
      salary,
      overallRating,
      overallRk,
    })),
  );
  // Overall is published beside the price for exactly the same players.
  assert.ok(
    changes.every(
      ({ next }) =>
        (next.currentRating === null) === (next.overallRating === null) &&
        (next.currentRk === null) === (next.currentRating === null),
    ),
  );
  assert.ok(s.lines.every((x) => x.salary === 5e6));
  s.lines.push(s.lines[0]);
  assert.throws(() => keeperBoard(s), /Duplicate/);
});

test("salary training allows for gaps in defensive replacement starts", () => {
  const row = {
    ...example().lines[0],
    year: 2026,
    posGroup: "D" as const,
    GP: 78,
    G: 6,
    A: 18,
    P: 24,
    PPP: 3,
    HIT: 110,
    BLK: 145,
    SOG: 115,
  };
  const present = nhlSeasonValue(row, row.year, "keeper");
  assert.ok(outcome(row) > present);
  assert.ok(Math.abs(outcome(row) - 0.13511737588497877) < 1e-12);
  assert.equal(outcome({ ...row, GP: 0 }), 0);
});

test("goalie slot competition fades at a starter workload", () => {
  const share = goalieRealizedShare(30, 2026);
  assert.ok(Math.abs(share - (0.35 + 0.5 * (30 / 59.04) ** 1.5)) < 1e-12);
  assert.ok(share < goalieRealizedShare(45, 2026));
  assert.equal(goalieRealizedShare(41, 2021), 0.85);
  assert.equal(goalieRealizedShare(60, 2026), 0.85);
});

test("training targets follow NHL production and discount only goalies", () => {
  const row = { ...example().lines[0], G: 40, A: 45, P: 85, SOG: 260 };
  const value = nhlSeasonValue(row, row.year, "keeper");
  assert.equal(value, 0.8340625909937005);
  assert.ok(value > 0);
  assert.equal(outcome(row), value);
  assert.equal(outcome({ ...row, seasonRating: 1 }), value);
  assert.equal(outcome({ ...row, GP: 0 }), 0);
  assert.equal(outcome(undefined), 0);
  const goalie = {
    ...row,
    posGroup: "G" as const,
    GP: 60,
    W: 40,
    TOI: 3500,
    SA: 1700,
    SV: 1580,
    GA: 120,
  };
  assert.equal(
    outcome(goalie),
    goalieRealizedShare(goalie.GP, goalie.year) *
      nhlSeasonValue(goalie, goalie.year, "keeper"),
  );
  // Workhorse starters realize a higher share of their NHL value in GSHL's
  // single active goalie slot than low-volume backups.
  assert.ok(goalieRealizedShare(60, 2026) > goalieRealizedShare(25, 2026));
  assert.ok(Math.abs(goalieRealizedShare(60, 2026) - 0.85) < 1e-12);
  assert.throws(() => outcome({ ...row, SOG: null }), /Missing or invalid/);
});
