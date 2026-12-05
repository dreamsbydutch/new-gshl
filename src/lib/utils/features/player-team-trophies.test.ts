import assert from "node:assert/strict";
import test from "node:test";
import type { GSHLTeam, TeamAward } from "@gshl-types";
import { playerTeamTrophies } from "./player-team-trophies";

void test("only the winning season team and relevant roster phase confer a team trophy", () => {
  const teams = [
    { id: "regular", ownerId: "first", seasonId: "s" },
    { id: "playoff", ownerId: "second", seasonId: "s" },
  ] as GSHLTeam[];
  const awards = [
    { award: "president", ownerId: "first" },
    { award: "sunview", teamId: "regular" },
    { award: "hickory", ownerId: "second" },
    { award: "gshlCup", ownerId: "second" },
    { award: "gshlCup", ownerId: "first" },
    { award: "hart", ownerId: "first" },
    { award: "norris", ownerId: "first" },
    { award: "president", teamId: "regular" },
  ].map((row) => ({ ...row, seasonId: "s" })) as TeamAward[];
  const splits = [
    { teamId: "regular", phase: "RS" },
    { teamId: "playoff", phase: "PO" },
  ].map((row) => ({
    ...row,
    seasonId: "s",
    id: row.teamId,
    stats: { days: 3 },
  }));
  assert.deepEqual(
    playerTeamTrophies(awards, teams, splits).map((row) => row.label),
    ["President's Trophy", "Two-Seven-Six Trophy", "GSHL Cup"],
  );
  assert.deepEqual(playerTeamTrophies(awards, teams, []), []);
});
