import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { record, report, failures, expire } from "../convex/traffic";

function invoke(fn: unknown, args: Record<string, unknown>, db: unknown = {}) {
  return (
    fn as {
      _handler: (
        ctx: unknown,
        args: Record<string, unknown>,
      ) => Promise<unknown>;
    }
  )._handler({ db }, args);
}
void test("only the server can write or read traffic", async () => {
  for (const fn of [record, report, failures])
    await assert.rejects(invoke(fn, { serverSecret: "" }), /Unauthorized/);
});
void test("limit traffic ingestion and bound the report window", async () => {
  const serverSecret = randomBytes(32).toString("hex");
  process.env.CONVEX_SERVER_SECRET = serverSecret;
  const db = {
    query: () => ({
      withIndex: () => ({ take: (n: number) => Array.from({ length: n }) }),
    }),
  };
  assert.equal(
    await invoke(record, { serverSecret, event: { metrics: { INP: 23 } } }, db),
    false,
  );
  await assert.rejects(
    invoke(report, { serverSecret, start: 0, end: 31 * 86400000 }),
    /Invalid reporting period/,
  );
});
void test("expiration deletes only the indexed batch older than 30 days", async () => {
  const deleted: string[] = [];
  const now = Date.now();
  const db = {
    delete: async (id: string) => {
      deleted.push(id);
    },
    query: () => ({
      withIndex: (name: string, select: (q: unknown) => unknown) => {
        assert.equal(name, "by_at");
        select({
          lt: (field: string, cutoff: number) => {
            assert.equal(field, "at");
            assert.ok(Math.abs(cutoff - (now - 30 * 86400000)) < 1000);
          },
        });
        return {
          take: (n: number) => {
            assert.equal(n, 500);
            return [{ _id: "old" }];
          },
        };
      },
    }),
  };
  await invoke(expire, {}, db);
  assert.deepEqual(deleted, ["old"]);
});
void test("log receiver validates the raw webhook body before accepting verification events", async () => {
  const secret = randomBytes(32).toString("hex");
  process.env.GSHL_CONVEX_LOG_SECRET = secret;
  process.env.VERCEL_ENV = "production";
  const { POST } = await import("../src/app/api/traffic/convex/route");
  const body = JSON.stringify([{ topic: "verification" }]);
  const signature =
    "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  const request = (text: string, header: string) =>
    new Request("https://gshlapp.vercel.app/api/traffic/convex", {
      method: "POST",
      body: text,
      headers: { "x-webhook-signature": header },
    });
  assert.equal((await POST(request(body, ""))).status, 401);
  assert.equal((await POST(request(body + " ", signature))).status, 401);
  assert.equal((await POST(request(body, signature))).status, 200);
});
void test("browser endpoint rejects wrong hosts, cross-origin writes and arbitrary text", async () => {
  process.env.VERCEL_ENV = "production";
  process.env.CONVEX_SERVER_SECRET = randomBytes(32).toString("hex");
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
