import assert from "node:assert/strict";
import test from "node:test";

import type { Contract, Player } from "@gshl-types";
import {
  ContractStatus,
  ContractType,
  ResignableStatus,
} from "../domain/constants";
import {
  buildDraftClassRows,
  getDraftClassCutoff,
  filterDraftClassRows,
  summarizeDraftClass,
} from "./draft-classes";

function player(id: string, overrides: Partial<Player> = {}): Player {
  return {
    id,
    firstName: id,
    lastName: "Player",
    fullName: id + " Player",
    nhlPos: ["C"],
    posGroup: "F",
    nhlTeam: "TOR",
    ownerId: null,
    isActive: true,
    isSignable: true,
    isResignable: ResignableStatus.UFA,
    // Overall leads this list. The salary rating must not.
    currentRating: 50,
    overallRating: 99,
    salary: 1_000_000,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function contract(
  id: string,
  playerId: string,
  expiryStatus: Contract["expiryStatus"],
): Contract {
  return {
    id,
    playerId,
    ownerId: "owner-1",
    seasonId: "season-1",
    contractType: [ContractType.STANDARD],
    contractLength: 1,
    contractSalary: 1_000_000,
    signingDate: "2025-06-01",
    startDate: "2025-10-01",
    signingStatus: ContractStatus.DRAFTED,
    expiryStatus,
    expiryDate: "2026-03-01",
    capHit: 1_000_000,
    capHitEndDate: "2026-03-01",
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

void test("draft class rows distinguish guaranteed UFAs and sort by rating", () => {
  const rows = buildDraftClassRows({
    players: [
      player("Lower", { currentRating: 40, overallRating: 95 }),
      player("Guaranteed", { currentRating: 80, overallRating: 10 }),
    ],
    contracts: [contract("ufa", "Guaranteed", ContractStatus.UFA)],
    draftYear: 2026,
    offset: 0,
  });

  assert.deepEqual(
    rows.map((row) => [row.player.id, row.isGuaranteedUfa]),
    [
      ["Guaranteed", true],
      ["Lower", false],
    ],
  );
});

void test("draft class search, position, and certainty filters compose", () => {
  const rows = [
    {
      player: player("Forward", { fullName: "Alpha Forward" }),
      isGuaranteedUfa: true,
    },
    {
      player: player("Goalie", {
        fullName: "Beta Goalie",
        posGroup: "G",
        nhlPos: ["G"],
      }),
      isGuaranteedUfa: false,
    },
  ];
  assert.deepEqual(
    filterDraftClassRows({
      rows,
      search: "beta",
      position: "G",
      certainty: "projected",
    }).map((row) => row.player.id),
    ["Goalie"],
  );
  assert.deepEqual(summarizeDraftClass(rows), {
    available: 2,
    guaranteedUfas: 1,
    goalies: 1,
    averageRating: 50,
  });
});

void test("April 19 belongs to the next draft class at UTC midnight", () => {
  const cutoff = getDraftClassCutoff(2026, 0);
  assert.equal(cutoff.toISOString(), "2026-04-19T00:00:00.000Z");
  const expiryDate = "2026-04-19";
  const input = {
    players: [player("boundary")],
    contracts: [
      {
        ...contract("edge", "boundary", ContractStatus.UFA),
        expiryDate,
        capHitEndDate: expiryDate,
      },
    ],
    draftYear: 2026,
  };
  assert.deepEqual(buildDraftClassRows({ ...input, offset: 0 }), []);
  const [next] = buildDraftClassRows({ ...input, offset: 1 });
  assert.equal(next?.expiringContract?.id, "edge");
  assert.equal(next?.isGuaranteedUfa, true);
});

void test("unrated players do not dilute class averages and zero is retained", () => {
  const rows = [80, null, 0].map((currentRating, i) => ({
    player: player(String(i), { currentRating }),
    isGuaranteedUfa: false,
  }));
  assert.equal(summarizeDraftClass(rows.slice(0, 2)).averageRating, 80);
  assert.equal(summarizeDraftClass(rows).averageRating, 40);
  assert.equal(summarizeDraftClass(rows.slice(1, 2)).averageRating, null);
});
