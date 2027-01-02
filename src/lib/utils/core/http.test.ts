import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  HttpError,
  fetchFeed,
  readResponseBytes,
  trustedSourceUrl,
} from "./http";
import { matchesSecret } from "./secret";

function respond(t: TestContext, statuses: number[]) {
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      assert.ok(init.signal, "every request needs a deadline");
      return new Response("{}", { status: statuses[calls++] ?? 200 });
    },
  );
  return () => calls;
}

void test("a refused request is not repeated", async (t) => {
  const calls = respond(t, [404]);
  await assert.rejects(
    fetchFeed("https://a.test", { attempts: 3, label: "Feed" }),
    (error) => error instanceof HttpError && error.status === 404,
  );
  assert.equal(calls(), 1);
});

void test("outages and rate limits are retried", async (t) => {
  const calls = respond(t, [503, 429, 200]);
  await fetchFeed("https://a.test", { attempts: 3, retryDelayMs: 1 });
  assert.equal(calls(), 3);
});

void test("the last outage is reported once tries run out", async (t) => {
  const calls = respond(t, [500, 502]);
  await assert.rejects(
    fetchFeed("https://a.test", {
      attempts: 2,
      retryDelayMs: 1,
      label: "Feed",
    }),
    /Feed returned HTTP 502/,
  );
  assert.equal(calls(), 2);
});

void test("responses stop at the size limit", async () => {
  assert.equal((await readResponseBytes(new Response("1234"), 4)).length, 4);
  await assert.rejects(readResponseBytes(new Response("12345"), 4), /limit/);
  await assert.rejects(
    readResponseBytes(
      new Response("1", { headers: { "content-length": "99" } }),
      4,
    ),
    /limit/,
  );
});

void test("only approved public sites may be read", () => {
  const sites = ["nhle.com"];
  assert.equal(
    trustedSourceUrl("https://api-web.nhle.com/v1/x", sites),
    "https://api-web.nhle.com/v1/x",
  );
  for (const url of [
    "http://api-web.nhle.com/",
    "https://evilnhle.com/",
    "https://nhle.com.evil.test/",
    "https://nhle.com@127.0.0.1/",
    "https://user:pw@nhle.com/",
    "https://nhle.com:8080/",
    "https://169.254.169.254/latest",
    "file:///etc/passwd",
    "nope",
  ])
    assert.throws(() => trustedSourceUrl(url, sites), /Source address/, url);
});

void test("secrets match only when present and identical", () => {
  assert.equal(matchesSecret("abc", "abc"), true);
  for (const [given, expected] of [
    ["abd", "abc"],
    ["ab", "abc"],
    ["abcd", "abc"],
    ["", ""],
    [undefined, undefined],
    ["abc", undefined],
  ])
    assert.equal(matchesSecret(given, expected), false);
});
