import assert from "node:assert/strict";
import test from "node:test";
import { getNhlPlayerProfile } from "./nhl-player-profile";
import { getPlayerGameLog } from "./player-game-log";

void test("header skips supplemental stats; traded season stats retain team attribution", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const teams = [
    { id: 21, franchiseId: 27, triCode: "COL", fullName: "Colorado Avalanche" },
    { id: 25, franchiseId: 15, triCode: "DAL", fullName: "Dallas Stars" },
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
      assert.ok(!filter.includes("playerId="));
      assert.ok(!filter.includes("teamId="));
      assert.ok(url.searchParams.get("sort"));
      result = {
        total: 1,
        data: [
          {
            playerId: 8478420,
            seasonId: 20242025,
            hits: filter.includes("franchiseId=27") ? 38 : 10,
            blockedShots: filter.includes("franchiseId=27") ? 35 : 9,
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

void test("skater game log populates hits and blocks via franchise realtime report", async () => {
  const original = globalThis.fetch;
  const realtimeFilters: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    if (url.pathname.endsWith("/standings/now"))
      return new Response(
        JSON.stringify({ standings: [{ seasonId: 20262027 }] }),
      );
    if (url.pathname.endsWith("/20262027/2"))
      return new Response(
        JSON.stringify({
          seasonId: 20262027,
          gameLog: [
            {
              gameId: 2026020583,
              gameDate: "2026-12-23",
              teamAbbrev: "EDM",
              opponentAbbrev: "CGY",
              homeRoadFlag: "H",
              goals: 1,
              assists: 1,
              points: 2,
              shots: 4,
              toi: "25:17",
            },
          ],
        }),
      );
    if (url.pathname.endsWith("/20262027/3"))
      return new Response(JSON.stringify({ seasonId: 20262027, gameLog: [] }));
    if (url.pathname.endsWith("/team"))
      return new Response(
        JSON.stringify({
          data: [{ id: 22, franchiseId: 25, triCode: "EDM", fullName: "Edmonton Oilers" }],
        }),
      );
    if (url.pathname.endsWith("/skater/realtime")) {
      const filter = url.searchParams.get("cayenneExp") ?? "";
      realtimeFilters.push(filter);
      assert.equal(url.searchParams.get("isGame"), "true");
      assert.equal(url.searchParams.get("isAggregate"), "false");
      assert.ok(!filter.includes("playerId="));
      assert.ok(url.searchParams.get("sort"));
      return new Response(
        JSON.stringify({
          total: 1,
          data: [
            {
              playerId: 8478402,
              gameId: 2026020583,
              hits: 3,
              blockedShots: 2,
            },
          ],
        }),
      );
    }
    return new Response(JSON.stringify({ games: [] }));
  };
  try {
    const result = await getPlayerGameLog("8478402");
    assert.deepEqual(realtimeFilters, [
      "franchiseId=25 and gameTypeId=2 and seasonId<=20262027 and seasonId>=20262027",
    ]);
    assert.equal(result.gameLog[0]?.hits, 3);
    assert.equal(result.gameLog[0]?.blockedShots, 2);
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
