import assert from "node:assert/strict";
import test from "node:test";
import type { LeagueTradeSummary } from "@gshl-lib/types/trades";
import type { TradeAsset } from "./trade-values";
import {
  EVEN_TRADE_MARGIN,
  evaluateRecordedTrade,
  evaluateTradeSides,
  resolveTradeAsset,
} from "./trade-evaluation";

const asset = (
  id: string,
  label: string,
  points: number,
  extra: Partial<TradeAsset> = {},
): TradeAsset => ({
  id,
  label,
  points,
  detail: "Test asset",
  ...extra,
});

void test("declares a clear winner and loser when the gap exceeds the even-trade margin", () => {
  const result = evaluateTradeSides(
    {
      teamId: "team-a",
      teamName: "Toronto",
      received: [asset("player-1", "Star Center", 520)],
    },
    {
      teamId: "team-b",
      teamName: "Montreal",
      received: [
        asset("player-2", "Depth Wing", 210),
        asset("pick-1", "2027 Round 2 · Pick 25", 160, { draftYear: "2027" }),
      ],
    },
  );
  assert.equal(result.sideA.totalPoints, 520);
  assert.equal(result.sideB.totalPoints, 370);
  assert.equal(result.verdict.status, "winner");
  assert.equal(result.verdict.winnerTeamId, "team-a");
  assert.equal(result.verdict.loserTeamId, "team-b");
  assert.equal(result.verdict.margin, 150);
  assert.equal(result.verdict.shareA + result.verdict.shareB, 100);
  assert.match(result.verdict.summary, /Toronto won the trade by 150 pts/);
});

void test("labels small margins within EVEN_TRADE_MARGIN as essentially even", () => {
  const result = evaluateTradeSides(
    {
      teamId: "team-a",
      teamName: "Boston",
      received: [asset("player-1", "Player A", 300)],
    },
    {
      teamId: "team-b",
      teamName: "Ottawa",
      received: [asset("pick-1", "Pick B", 300 + EVEN_TRADE_MARGIN)],
    },
  );
  assert.equal(result.verdict.status, "even");
  assert.equal(result.verdict.winnerTeamId, "team-b");
  assert.equal(result.verdict.margin, EVEN_TRADE_MARGIN);
  assert.match(result.verdict.summary, /Essentially even/);
});

void test("evaluates recorded trades by assigning received players and picks to each receiving team", () => {
  const trade: LeagueTradeSummary = {
    id: "trade-1",
    date: "2026-12-18",
    teamA: { id: "team-a", name: "Edmonton", logoUrl: null },
    teamB: { id: "team-b", name: "Calgary", logoUrl: null },
    players: [
      {
        playerId: "p1",
        playerName: "Connor McDavid",
        fromTeamId: "team-a",
        toTeamId: "team-b",
      },
      {
        playerId: "p2",
        playerName: "Young Forward",
        fromTeamId: "team-b",
        toTeamId: "team-a",
      },
    ],
    picks: [
      {
        pickId: "pk1",
        label: "2027 Round 1 · Pick 1",
        fromTeamId: "team-b",
        toTeamId: "team-a",
      },
    ],
    notes: "Blockbuster deal",
  };
  const assetById = new Map<string, TradeAsset>([
    ["player-p1", asset("player-p1", "Connor McDavid", 552)],
    ["player-p2", asset("player-p2", "Young Forward", 320)],
    [
      "pick-pk1",
      asset("pick-pk1", "2027 Round 1 · Pick 1", 1131, { draftYear: "2027" }),
    ],
  ]);

  const evaluated = evaluateRecordedTrade(trade, assetById);
  assert.equal(evaluated.sideA.totalPoints, 1451);
  assert.equal(evaluated.sideB.totalPoints, 552);
  assert.equal(evaluated.verdict.status, "winner");
  assert.equal(evaluated.verdict.winnerTeamId, "team-a");
  assert.equal(evaluated.verdict.loserTeamId, "team-b");
  assert.equal(evaluated.verdict.margin, 899);
});

void test("marks missing assets as unpriced rather than silently counting them as zero", () => {
  const missing = resolveTradeAsset(
    new Map(),
    "pick",
    "old-pick",
    "2025 Round 1 · Pick 4",
  );
  assert.equal(missing.unpriced, true);
  assert.equal(missing.points, 0);

  const result = evaluateTradeSides(
    {
      teamId: "team-a",
      teamName: "Team A",
      received: [missing],
    },
    {
      teamId: "team-b",
      teamName: "Team B",
      received: [asset("player-1", "Active Skater", 240)],
    },
  );
  assert.equal(result.verdict.status, "unpriced");
  assert.equal(result.sideA.hasUnpriced, true);
});

void test("handles negative contract value without producing invalid share bars", () => {
  const result = evaluateTradeSides(
    {
      teamId: "team-a",
      teamName: "Team A",
      received: [asset("player-1", "Overpaid Veteran", -40)],
    },
    {
      teamId: "team-b",
      teamName: "Team B",
      received: [asset("pick-1", "Late Pick", 60, { draftYear: "2027" })],
    },
  );
  assert.equal(result.verdict.status, "winner");
  assert.equal(result.verdict.winnerTeamId, "team-b");
  assert.equal(result.verdict.margin, 100);
  assert.equal(result.verdict.shareA, 0);
  assert.equal(result.verdict.shareB, 100);
});
