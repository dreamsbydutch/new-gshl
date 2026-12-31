import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { minorRosterLookup, teamLinks, rosterPositions } from "./minor-rosters";
import {
  requireRoleHistory,
  resolveForwardFallbacks,
  storeRoleHistory,
} from "./forward-fallbacks";
import { assessRoles } from "../../domains/maintenance/forward-roles";

test("minor rosters match league, season, team, name and birthday and reject ambiguity", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gshl-minor-"));
  const url = "/ihdb/stats/leagues/seasons/teams/0073912027.html";
  const links = teamLinks('<a href="' + url + '">San Diego Gulls</a>', 2027);
  const roster = rosterPositions(
    "<table><tr><td>15</td><td>Test Player</td><td>R</td><td>2004-04-05</td></tr><tr><td>12</td><td>Other Player</td><td>F</td><td>2004-04-06</td></tr></table>",
  );
  assert.equal(roster.length, 1);
  await writeFile(join(dir, "ahl19412027.html.json"), JSON.stringify(links));
  const teamFile = join(dir, "0073912027.html.json");
  await writeFile(teamFile, JSON.stringify(roster));
  const profile = {
    playerId: 8483479,
    position: "C",
    firstName: { default: "Test" },
    lastName: { default: "Player" },
    birthDate: "2004-04-05",
    seasonTotals: [
      {
        season: 20262027,
        gameTypeId: 2,
        gamesPlayed: 4,
        leagueAbbrev: "AHL",
        teamName: { default: "San Diego Gulls" },
      },
    ],
  };
  const lookup = minorRosterLookup(dir, true);
  assert.deepEqual(await lookup(profile, 20262027), {
    source: "AHL",
    position: "RW",
  });
  assert.equal(
    await lookup({ ...profile, birthDate: "2004-04-07" }, 20262027),
    undefined,
  );
  assert.equal(await lookup(profile, 20252026), undefined);
  await writeFile(teamFile, JSON.stringify([...roster, ...roster]));
  assert.equal(
    await minorRosterLookup(dir, true)(profile, 20262027),
    undefined,
  );
});

test("active players without current appearances reuse raw history or a single bio fallback offline", async () => {
  const root = await mkdtemp(join(tmpdir(), "gshl-history-"));
  const last = {
    name: "Test",
    nhlApiId: "8481111",
    ...assessRoles(
      Array.from({ length: 30 }, (_, id) => ({
        id,
        date: "2026-04-15",
        role: "LW" as const,
        draws: 0,
      })),
    ),
  };
  await storeRoleHistory(root, {
    season: 20252026,
    games: 30,
    previews: 30,
    players: [last],
  });
  const profiles = ["8481111", "8482222", "8483333", "8484444"].map((id) => ({
    id,
    nhlApiId: id,
    isActive: id !== "8483333",
    posGroup: "F",
    nhlPos: id === "8484444" ? ["C", "LW"] : ["F"],
  }));
  const review = await resolveForwardFallbacks(
    { season: 20262027, games: 0, previews: 0, players: [] },
    profiles,
    root,
    {
      offline: true,
      puckPedia: new Map([
        ["8482222", "RW"],
        ["8484444", "RW"],
      ]),
    },
  );
  assert.deepEqual(
    review.players.map((r) => r.source),
    ["history", "puckpedia", "held"],
  );
  assert.throws(() => requireRoleHistory(review), /history/);
  requireRoleHistory({ historySeasons: [20252026, 20242025] });
  await assert.rejects(
    storeRoleHistory(root, {
      season: 20262027,
      games: 1,
      previews: 1,
      players: review.players,
    }),
    /NHL-only/,
  );
});
