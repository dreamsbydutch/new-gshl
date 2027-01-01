import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const api = randomBytes(32).toString("hex");
const token = "phc_" + randomBytes(20).toString("hex");
Object.assign(process.env, {
  GSHL_POSTHOG_REGION: "eu",
  GSHL_POSTHOG_PROJECT_ID: "123",
  GSHL_POSTHOG_PROJECT_TOKEN: token,
  GSHL_POSTHOG_READ_KEY: api,
  VERCEL_ENV: "production",
});
void test("diagnostics use only regional PostHog endpoints and keep read credentials out of capture", async (t) => {
  const { POST } = await import("../src/app/api/traffic/route");
  const { diagnostics } = await import("../src/server/posthog");
  const measurement = { metrics: { LCP: 325 } };
  const issue = {
    category: "TypeError",
    page: "/admin",
    frames: ["file.js:1:2"],
  };
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    const body = init.body;
    assert.ok(typeof body === "string");
    if (url === "https://eu.i.posthog.com/i/v0/e/") {
      assert.ok(!body.includes(api));
      assert.equal(new Headers(init.headers).get("Authorization"), null);
      const record = JSON.parse(body) as {
        api_key: string;
        event: string;
        properties: Record<string, unknown>;
      };
      assert.equal(record.api_key, token);
      assert.equal(record.event, "$exception");
      assert.equal(record.properties.$process_person_profile, false);
      assert.equal(
        record.properties.gshl_payload,
        JSON.stringify({
          page: "/admin",
          category: "TypeError",
          frames: issue.frames,
        }),
      );
      return Response.json({ status: 1 });
    }
    assert.equal(url, "https://eu.posthog.com/api/projects/123/query/");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer " + api,
    );
    assert.ok(!body.includes(token));
    return Response.json({
      results: [
        [10, JSON.stringify(body.includes("$exception") ? issue : measurement)],
      ],
    });
  });
  const host = "https://gshlapp.vercel.app";
  const body = JSON.stringify(issue);
  const result = await POST(
    new Request(host + "/api/traffic", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: host,
        "content-length": String(body.length),
      },
      body,
    }),
  );
  assert.equal(result.status, 204);
  const data = await diagnostics(0, 20000);
  assert.equal(data.status, "ready");
  if (data.status === "ready") {
    assert.equal(data.issues[0]?.at, 10000);
    assert.equal(data.vitals[0]?.p75, 325);
  }
  assert.equal(calls.length, 3);
});
void test("request timings use their own event and reader", async (t) => {
  const { POST } = await import("../src/app/api/traffic/route");
  const { diagnostics, requestReport } = await import("../src/server/posthog");
  const row = {
    route: "/api/nhl",
    count: 2,
    bytes: 500,
    ms: 90,
    slowest: 60,
    failed: 0,
  };
  const payload = JSON.stringify({ requests: [row] });
  const events: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = init.body as string;
    if (url.endsWith("/i/v0/e/")) {
      events.push((JSON.parse(body) as { event: string }).event);
      return Response.json({ status: 1 });
    }
    // Traffic queries must never select the request event.
    return Response.json({
      results: body.includes("gshl_requests")
        ? [
            [10, payload],
            [9, payload],
          ]
        : [],
    });
  });
  const host = "https://gshlapp.vercel.app";
  const result = await POST(
    new Request(host + "/api/traffic", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: host,
        "content-length": String(payload.length),
      },
      body: payload,
    }),
  );
  assert.equal(result.status, 204);
  assert.deepEqual(events, ["gshl_requests"]);
  assert.deepEqual(await requestReport(0, 20000), {
    status: "ready",
    limited: false,
    rows: [{ ...row, count: 4, bytes: 1000, ms: 180 }],
  });
  const traffic = await diagnostics(0, 20000);
  assert.ok(traffic.status === "ready" && traffic.vitals.length === 0);
});
void test("provider errors stay distinct from empty traffic", async (t) => {
  const { diagnostics } = await import("../src/server/posthog");
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private provider response", { status: 403 }),
  );
  assert.deepEqual(await diagnostics(0, 20000), { status: "error" });
});
void test("browser endpoint rejects wrong hosts, cross-origin writes and arbitrary text", async () => {
  process.env.VERCEL_ENV = "production";
  const { POST } = await import("../src/app/api/traffic/route");
  const site = "https://gshlapp.vercel.app";
  const request = (host: string, origin: string) =>
    new Request(host + "/api/traffic", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "content-length": "19",
      },
      body: JSON.stringify({ message: "private" }),
    });
  assert.equal((await POST(request(site, "https://example.org"))).status, 403);
  assert.equal((await POST(request("https://example.org", site))).status, 403);
  assert.equal((await POST(request(site, site))).status, 400);
});
