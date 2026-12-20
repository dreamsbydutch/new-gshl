import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/nhl/period-ranks/route";

const url =
  "https://example.com/api/nhl/period-ranks?player=1234567&group=F&season=20252026&end=2025-12-07&days=rolling";
void test("unsupported rolling dates stop at one NHL request without inventing ranks", async (t) => {
  const requests = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 400 }),
  );
  const result = await GET(new Request(url));
  assert.deepEqual(await result.json(), {
    week: null,
    fortnight: null,
    month: null,
  });
  assert.equal(requests.mock.callCount(), 1);
});
void test("one rolling request returns all three supported windows", async (t) => {
  const requests = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [], total: 0 }),
  );
  const result = await GET(new Request(url));
  const empty = { played: false, metrics: {} };
  assert.deepEqual(await result.json(), {
    week: empty,
    fortnight: empty,
    month: empty,
  });
  assert.equal(requests.mock.callCount(), 6);
});
