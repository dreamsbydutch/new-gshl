import assert from "node:assert/strict";
import test from "node:test";
import type { Contract, Player, Season } from "@gshl-types";
import type { TradeAsset } from "@gshl-lib/types/trades";
import {
  buildTeamMarketSnapshot,
  projectTradeCapImpact,
} from "./team-market-snapshot";

void test("buildTeamMarketSnapshot computes multi-year cap projections and positional strength/holes", () => {
  const seasons = [
    {
      id: "s-2027",
      year: "2027",
      name: "2026-27",
      startDate: "2026-09-01",
      endDate: "2027-06-30",
      isActive: true,
      nhlOnly: false,
    },
  ] as unknown as Season[];

  const players = [
    {
      id: "p1",
      fullName: "Star Center",
      isActive: true,
      posGroup: "F",
      nhlPos: ["C"],
      currentRating: 90,
      currentRk: 5,
    },
    {
      id: "p2",
      fullName: "Second Center",
      isActive: true,
      posGroup: "F",
      nhlPos: ["C", "LW"],
      currentRating: 78,
      currentRk: 50,
    },
    {
      id: "p3",
      fullName: "Depth Center",
      isActive: true,
      posGroup: "F",
      nhlPos: ["C"],
      currentRating: 60,
      currentRk: 200,
    },
    {
      id: "p4",
      fullName: "Lone Goalie",
      isActive: true,
      posGroup: "G",
      nhlPos: ["G"],
      currentRating: 70,
      currentRk: 90,
    },
  ] as unknown as Player[];

  const contracts = [
    {
      id: "c1",
      playerId: "p1",
      ownerId: "owner-1",
      contractType: ["STANDARD"],
      expiryStatus: "UFA",
      contractSalary: 6_000_000,
      capHit: 6_000_000,
      startDate: "2025-09-01",
      expiryDate: "2028-06-30",
      capHitEndDate: "2028-06-30",
    },
    {
      id: "c2",
      playerId: "p-buyout",
      ownerId: "owner-1",
      contractType: ["STANDARD"],
      expiryStatus: "Buyout",
      contractSalary: 2_000_000,
      capHit: 1_000_000,
      startDate: "2025-09-01",
      expiryDate: "2027-06-30",
      capHitEndDate: "2027-06-30",
    },
  ] as unknown as Contract[];

  const snapshot = buildTeamMarketSnapshot({
    players,
    contracts,
    seasons,
    baseSeason: seasons[0],
  });

  assert.equal(snapshot.capSeasons.length, 3);
  assert.equal(snapshot.capSeasons[0]?.label, "26-27");
  assert.equal(snapshot.capSeasons[0]?.activeCap, 6_000_000);
  assert.equal(snapshot.capSeasons[0]?.buyoutCap, 1_000_000);
  assert.equal(snapshot.capSeasons[0]?.remaining, 18_000_000);
  assert.equal(snapshot.capSeasons[0]?.signedCount, 1);

  assert.equal(snapshot.capSeasons[1]?.label, "27-28");
  assert.equal(snapshot.capSeasons[1]?.activeCap, 6_000_000);
  assert.equal(snapshot.capSeasons[1]?.buyoutCap, 0);
  assert.equal(snapshot.capSeasons[1]?.remaining, 19_000_000);

  assert.equal(snapshot.capSeasons[2]?.label, "28-29");
  assert.equal(snapshot.capSeasons[2]?.committed, 0);
  assert.equal(snapshot.capSeasons[2]?.signedCount, 0);

  const centers = snapshot.positions.find((p) => p.slot === "C")!;
  assert.equal(centers.playerCount, 3);
  assert.equal(centers.ratedStarters, 2);
  assert.equal(centers.averageStarterRating, 84);
  assert.equal(centers.status, "strong");

  const goalies = snapshot.positions.find((p) => p.slot === "G")!;
  assert.equal(goalies.ratedStarters, 1);
  assert.equal(goalies.targetStarters, 2);
  assert.equal(goalies.playerCount, 1);
  assert.equal(goalies.status, "hole");

  const impact = projectTradeCapImpact({
    capSeasons: snapshot.capSeasons,
    outgoingAssets: [
      {
        playerId: "p1",
        isUnderContract: true,
        capHit: 6_000_000,
        contractSalary: 6_000_000,
        yearsRemaining: 2,
      } as unknown as TradeAsset,
    ],
    incomingAssets: [
      {
        playerId: "p-in",
        isUnderContract: true,
        capHit: 8_500_000,
        contractSalary: 8_500_000,
        yearsRemaining: 1,
      } as unknown as TradeAsset,
    ],
  });
  assert.equal(impact.length, 3);
  assert.equal(impact[0]?.delta, -2_500_000);
  assert.equal(impact[0]?.afterRemaining, 15_500_000);
  assert.equal(impact[1]?.delta, 6_000_000);
  assert.equal(impact[1]?.afterRemaining, 25_000_000);
  assert.equal(impact[2]?.delta, 0);
});
