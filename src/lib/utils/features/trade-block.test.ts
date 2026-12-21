import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTradeProposalMessage,
  describeTradePlayerSalary,
  filterTradeAssets,
  formatContractTermLabel,
  normalizeTradeBlockNote,
  summarizeTradeSide,
  TRADE_BLOCK_NOTE_LIMIT,
  getTradeBlockPerspective,
} from "./trade-block";
import type { TradeAsset } from "@gshl-lib/types/trades";

void test("trade block notes are trimmed for compact listings", () => {
  assert.equal(
    normalizeTradeBlockNote("  Looking for   picks\n or cap relief.  "),
    "Looking for picks or cap relief.",
  );
  assert.equal(normalizeTradeBlockNote("   "), undefined);
});

void test("trade block notes have a bounded public payload", () => {
  assert.throws(
    () => normalizeTradeBlockNote("x".repeat(TRADE_BLOCK_NOTE_LIMIT + 1)),
    /180 characters or fewer/,
  );
});

void test("trade block follows the selected owner without exposing another team's editor", () => {
  const listings = [
    { ownerId: "a", player: "one" },
    { ownerId: "b", player: "two" },
  ];
  const own = getTradeBlockPerspective(listings, "a", "a", true);
  assert.deepEqual(own.teamListings, [listings[0]]);
  assert.deepEqual(own.leagueListings, [listings[1]]);
  assert.equal(own.canManageTeam, true);
  assert.equal(own.canRemoveTeamListings, true);
  const other = getTradeBlockPerspective(listings, "b", "a", true);
  assert.deepEqual(other.teamListings, [listings[1]]);
  assert.equal(other.canManageTeam, false);
  assert.equal(other.canRemoveTeamListings, false);
  assert.equal(
    getTradeBlockPerspective(listings, "a", "a", false).canManageTeam,
    false,
  );
  assert.equal(
    getTradeBlockPerspective(listings, "", null, true).canManageTeam,
    false,
  );
  assert.equal(
    getTradeBlockPerspective(listings, "b", null, true, true)
      .canRemoveTeamListings,
    true,
  );
  assert.deepEqual(
    getTradeBlockPerspective(listings, "inactive", "a", true).teamListings,
    [],
  );
  assert.deepEqual(listings, [
    { ownerId: "a", player: "one" },
    { ownerId: "b", player: "two" },
  ]);
});

void test("trade market helpers filter assets, summarize sides, and format two-team proposals", () => {
  const skater = {
    listingId: "l1",
    ownerId: "b",
    playerId: "p1",
    nhlApiId: 1,
    fullName: "Connor McDavid",
    posGroup: "F",
    nhlPos: ["C"],
    nhlTeam: ["EDM"],
    overallRating: 99,
    overallRank: 1,
    isUnderContract: true,
    expiryStatus: "UFA",
    contractSalary: 6_500_000,
    yearsRemaining: 2,
    capHit: 6_500_000,
    contractLength: 3,
    expiryDate: "2028-06-30",
    team: { name: "Oilers", abbr: "EDM", logoUrl: null },
    note: "Looking for defense",
    listedAt: null,
    updatedAt: null,
  } as unknown as TradeAsset;
  const pick = {
    pickId: "pick-1",
    ownerId: "a",
    fullName: "2027-28 · Round 1 · TOR",
    round: 1,
    seasonId: "s-2027",
    draft: "2027-28",
    listingId: null,
    note: null,
    team: { name: "Leafs", abbr: "TOR", logoUrl: null },
  } as unknown as TradeAsset;

  assert.equal(filterTradeAssets([skater, pick], { group: "pick" }).length, 1);
  assert.equal(
    filterTradeAssets([skater, pick], { query: "mcdavid" }).length,
    1,
  );
  assert.equal(
    filterTradeAssets([skater, pick], { query: "2027-28" }).length,
    1,
  );

  assert.equal(formatContractTermLabel(1, "RFA"), "Pending RFA");
  assert.equal(formatContractTermLabel(1, "UFA"), "Pending UFA");
  assert.equal(formatContractTermLabel(2, "UFA"), "One more year");
  assert.equal(formatContractTermLabel(3, "UFA"), "Two more years");
  assert.equal(formatContractTermLabel(4, "UFA"), "3 more years");
  assert.equal(formatContractTermLabel(null, null), "Term unavailable");

  const summary = summarizeTradeSide([skater, pick]);
  assert.deepEqual(summary, {
    totalCount: 2,
    playerCount: 1,
    pickCount: 1,
    contractedCount: 1,
    totalSalary: 6_500_000,
    totalCapHit: 6_500_000,
  });

  const proposal = buildTradeProposalMessage({
    viewerTeamName: "Leafs",
    partnerTeamName: "Oilers",
    viewerSends: [pick],
    partnerSends: [skater],
    message: "Let me know if you want another mid-round pick.",
  });
  assert.match(proposal, /Trade proposal: Leafs ↔ Oilers/);
  assert.match(proposal, /Oilers sends:\n- Connor McDavid \(\$6\.500 M, One more year\)/);
  assert.match(proposal, /Leafs sends:\n- 2027-28 · Round 1 · TOR/);
  assert.match(proposal, /Note: Let me know if you want another mid-round pick\./);

  assert.deepEqual(
    describeTradePlayerSalary({
      isUnderContract: true,
      contractSalary: 4_250_000,
      capHit: 3_000_000,
      yearsRemaining: 2,
      expiryStatus: "UFA",
      baseSalary: null,
      isSignable: false,
    }),
    {
      primary: "$4.250 M",
      termLabel: "One more year",
      termClassName: "text-emerald-800",
      secondary: "Cap $3.000 M",
      isContracted: true,
    },
  );

  assert.deepEqual(
    describeTradePlayerSalary({
      isUnderContract: true,
      contractSalary: 2_000_000,
      capHit: 2_000_000,
      yearsRemaining: 1,
      expiryStatus: "RFA",
      baseSalary: 3_000_000,
      isSignable: true,
    }),
    {
      primary: "$2.000 M",
      termLabel: "Pending RFA",
      termClassName: "text-orange-700",
      secondary: "RFA $3.450 M",
      isContracted: true,
    },
  );

  assert.deepEqual(
    describeTradePlayerSalary({
      isUnderContract: false,
      contractSalary: null,
      capHit: null,
      yearsRemaining: null,
      expiryStatus: null,
      baseSalary: 2_500_000,
      isSignable: true,
    }),
    {
      primary: "$2.500 M",
      termLabel: "Est. signing",
      termClassName: "text-slate-500",
      secondary: null,
      isContracted: false,
    },
  );

  assert.deepEqual(
    describeTradePlayerSalary({
      isUnderContract: false,
      contractSalary: null,
      capHit: null,
      yearsRemaining: null,
      expiryStatus: null,
      baseSalary: null,
      isSignable: false,
    }),
    {
      primary: "Unsigned",
      termLabel: null,
      termClassName: null,
      secondary: null,
      isContracted: false,
    },
  );
});
