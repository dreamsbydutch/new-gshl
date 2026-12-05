import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerHistorySummary } from "@gshl-lib/types/player-history";
import { gshlHistoryRows, playerFranchiseDays } from "./player-gshl-history";
const summary: PlayerHistorySummary = {
  teams: [
    {
      id: "a1",
      seasonId: "s1",
      franchiseId: "a",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "a2",
      seasonId: "s2",
      franchiseId: "a",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "b2",
      seasonId: "s2",
      franchiseId: "b",
      name: "Same name",
      logoUrl: null,
    },
    {
      id: "draft",
      seasonId: "s2",
      franchiseId: "draft",
      name: "Draft only",
      logoUrl: null,
    },
  ],
  seasons: [
    { id: "s1", year: 2025, name: "2025-26" },
    { id: "s2", year: 2026, name: "2026-27" },
  ],
  splits: [
    {
      id: "1",
      seasonId: "s1",
      teamId: "a1",
      phase: "RS",
      stats: { days: 100, GP: 10, G: 0 },
    },
    { id: "2", seasonId: "s1", teamId: "a1", phase: "PO", stats: { days: 20 } },
    { id: "3", seasonId: "s2", teamId: "a2", phase: "RS", stats: { days: 50 } },
    {
      id: "lt",
      seasonId: "s2",
      teamId: "a2",
      phase: "LT",
      stats: { days: 12 },
    },
    { id: "4", seasonId: "s2", teamId: "b2", phase: "RS", stats: { days: 30 } },
  ],
  events: [],
  truncated: false,
};
void test("franchise pie combines season teams and phases by franchise ID without draft-only teams", () => {
  assert.deepEqual(
    playerFranchiseDays(summary).map((row) => [row.franchiseId, row.days]),
    [
      ["a", 170],
      ["b", 30],
    ],
  );
  assert.equal(summary.splits[0]?.stats.days, 100);
  assert.deepEqual(
    playerFranchiseDays({
      ...summary,
      splits: [
        { ...summary.splits[0], stats: { days: null } },
        { ...summary.splits[1]!, stats: { days: "bad" } },
      ],
    }),
    [],
  );
});
void test("history phase rows are newest first, preserve team stints and fill missing seasons", () => {
  assert.deepEqual(
    gshlHistoryRows(summary, "RS").map((row) => row.id),
    ["3", "4", "1"],
  );
  const playoffs = gshlHistoryRows(summary, "PO");
  assert.equal(playoffs[0]?.seasonId, "s2");
  assert.deepEqual(playoffs[0]?.stats, {});
  assert.equal(playoffs[1]?.id, "2");
  assert.equal(gshlHistoryRows(summary, "LT").length, 2);
  assert.equal(summary.seasons[0]?.id, "s1");
});
