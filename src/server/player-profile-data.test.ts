import assert from "node:assert/strict";
import test from "node:test";
import { getNhlPlayerProfile } from "./nhl-player-profile";
import { getPlayerGameLog } from "./player-game-log";

void test("header skips supplemental stats; traded season stats retain team attribution", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const teams = [
    { id: 21, triCode: "COL", fullName: "Colorado Avalanche" },
    { id: 25, triCode: "DAL", fullName: "Dallas Stars" },
  ];
  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    requests.push(url.href);
    let result: unknown;
    if (url.pathname.endsWith("/landing"))
      result = {
        position: "R",
        seasonTotals: teams.map((team) => ({
          season: 20242025,
          gameTypeId: 2,
          leagueAbbrev: "NHL",
          teamName: { default: team.fullName },
        })),
      };
    else if (url.pathname.endsWith("/team")) result = { data: teams };
    else {
      const filter = url.searchParams.get("cayenneExp") ?? "";
      result = {
        data: filter.includes("gameTypeId=3")
          ? []
          : [
              {
                seasonId: 20242025,
                teamAbbrevs: "COL,DAL",
                hits: filter.includes("teamId=21")
                  ? 38
                  : filter.includes("teamId=25")
                    ? 10
                    : 48,
                blockedShots: filter.includes("teamId=21")
                  ? 35
                  : filter.includes("teamId=25")
                    ? 9
                    : 44,
              },
            ],
      };
    }
    return new Response(JSON.stringify(result));
  };
  try {
    await getNhlPlayerProfile("8478420");
    assert.ok(requests.every((url) => !url.includes("realtime")));
    const profile = await getNhlPlayerProfile("8478420", true);
    assert.deepEqual(
      profile.seasonTotals.map((row) => [row.hits, row.blockedShots]),
      [
        [38, 35],
        [10, 9],
      ],
    );
  } finally {
    globalThis.fetch = original;
  }
});

void test("retired player log uses league season rather than last active season", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    requests.push(url);
    return new Response(
      JSON.stringify(
        url.includes("standings")
          ? { standings: [{ seasonId: 20262027 }] }
          : { seasonId: 20262027 },
      ),
    );
  };
  try {
    const result = await getPlayerGameLog("8470595");
    assert.equal(result.seasonId, 20262027);
    assert.deepEqual(result.gameLog, []);
    assert.ok(requests.some((url) => url.endsWith("20262027/2")));
    assert.ok(requests.some((url) => url.endsWith("20262027/3")));
    assert.ok(requests.every((url) => !url.includes("game-log/now")));
  } finally {
    globalThis.fetch = original;
  }
});
