import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeRequests,
  REQUEST_ROUTES,
  requestEvent,
  requestReportBody,
  requestRoute,
  requestTiming,
} from "./request-timings";

const origin = "https://gshlapp.vercel.app";
void test("groups requests without keeping IDs, queries or other sites", () => {
  const cases: [string, string | null][] = [
    ["/api/nhl?view=standings&season=20262027", "/api/nhl"],
    ["/api/nhl/player/8478402/news", "/api/nhl/player/[id]/news"],
    ["/api/nhl/game/2026020001/roster", "/api/nhl/game/[id]/roster"],
    ["/api/auth/callback/google?code=private", "/api/auth"],
    ["/api/admin/traffic?range=24h", "/api/admin"],
    ["/api/unknown/thing", null],
    ["/_next/static/chunks/1-a.js", "App code and styles"],
    ["/_next/image?url=x", "Optimized images"],
    ["/matchup/private-id?_rsc=1", "Pages and navigation"],
    ["/", "Pages and navigation"],
    ["/logos/a.png", "Site files"],
    ["https://assets.nhle.com/a.svg", null],
  ];
  for (const [path, route] of cases)
    assert.equal(requestRoute(new URL(path, origin).href, origin), route, path);
});

const entry = {
  name: origin + "/api/nhl/injuries",
  transferSize: 5000,
  requestStart: 100,
  responseEnd: 350,
  duration: 900,
};
void test("cache hits transfer nothing, failures always count", () => {
  assert.equal(requestTiming({ ...entry, transferSize: 0 }, origin), null);
  assert.deepEqual(requestTiming(entry, origin), {
    route: "/api/nhl/injuries",
    count: 1,
    bytes: 5000,
    ms: 250,
    slowest: 250,
    failed: 0,
  });
  assert.equal(
    requestTiming({ ...entry, transferSize: 0, responseStatus: 502 }, origin)
      ?.failed,
    1,
  );
});

void test("merges by route with the largest transfer first", () => {
  const small = requestTiming(entry, origin)!;
  const large = { ...small, route: "Site files", bytes: 9000 };
  assert.deepEqual(
    mergeRequests([small, large, { ...small, slowest: 400 }]).map((row) => [
      row.route,
      row.count,
      row.bytes,
      row.slowest,
    ]),
    [
      ["/api/nhl/injuries", 2, 10000, 400],
      ["Site files", 1, 9000, 250],
    ],
  );
  assert.equal(small.count, 1);
});

void test("the largest report fits the endpoint limit", () => {
  const body = requestReportBody(
    REQUEST_ROUTES.map((route) => ({
      route,
      count: 99_999,
      bytes: 9_999_999_999,
      ms: 999_999_999,
      slowest: 3_600_000,
      failed: 99_999,
    })),
  );
  assert.ok(
    JSON.stringify(body).length <= 2048,
    String(JSON.stringify(body).length),
  );
  assert.equal(requestReportBody([]), null);
  assert.ok(
    !requestEvent.safeParse({
      requests: [{ ...body!.requests[0], route: "/matchup/private" }],
    }).success,
  );
});
