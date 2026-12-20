import assert from "node:assert/strict";
import test from "node:test";
import {
  completedRegularSeasonGames,
  fetchNightlyNhlSnapshot,
} from "./nightly-season-source";

const teams = [1, 2].map((teamId) => ({ teamId, gamesPlayed: 1 }));
const games = teams.map((team) => ({ ...team, gameId: 2026020001 }));

test("completed games need two distinct clubs and reconciled totals", () => {
  assert.deepEqual(completedRegularSeasonGames(games, teams, 20262027), [
    2026020001,
  ]);
  for (const rows of [
    games.slice(1),
    [...games, games[0]!],
    [],
    games.map((row) => ({ ...row, gameId: 2026030001 })),
    games.map((row) => ({ ...row, gameId: 2025020001 })),
  ])
    assert.throws(() => completedRegularSeasonGames(rows, teams, 20262027));
});

test("season reports use canonical NHL filters and team-game pagination", async () => {
  const reports: URL[] = [];
  await assert.rejects(
    fetchNightlyNhlSnapshot("2026-12-18", 20262027, {
      wait: async () => {},
      readJson: async (url) => {
        if (url.includes("/schedule/"))
          return { gameWeek: [{ date: "2026-12-18", games: [] }] };
        const u = new URL(url);
        if (u.searchParams.has("cayenneExp")) reports.push(u);
        if (
          u.pathname.endsWith("/team/summary") &&
          u.searchParams.get("isGame") === "true"
        )
          return { data: games.slice(1), total: 1 };
        return { data: [], total: 0 };
      },
    }),
    /Invalid NHL team-game identity/,
  );
  assert.equal(reports.length, 7);
  for (const url of reports)
    assert.equal(
      url.searchParams.get("cayenneExp"),
      "gameTypeId=2 and seasonId<=20262027 and seasonId>=20262027",
    );
  assert.match(reports.at(-1)!.searchParams.get("sort")!, /gameId.*teamId/);
});
