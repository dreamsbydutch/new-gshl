import assert from "node:assert/strict";
import test from "node:test";
import { reportWorker } from "./worker-report";

const target = { deployment: "happy-animal-1", serverSecret: "test-value" };
const report = {
  status: "failed",
  startedAt: 1,
  liveGames: true,
  error: "Yahoo stage failed",
} as const;

async function withReply(reply: () => Response) {
  const original = globalThis.fetch;
  let sent: { url: string; body: unknown } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent = { url, body: JSON.parse(init.body as string) };
    return reply();
  }) as typeof fetch;
  try {
    return { problem: await reportWorker(target, report), sent };
  } finally {
    globalThis.fetch = original;
  }
}

void test("reports to the chosen deployment", async () => {
  const { problem, sent } = await withReply(() =>
    Response.json({ status: "success", value: null }),
  );
  assert.equal(problem, null);
  assert.equal(sent?.url, "https://happy-animal-1.convex.cloud/api/mutation");
  assert.deepEqual(sent?.body, {
    path: "health:reportWorker",
    format: "json",
    args: { serverSecret: "test-value", ...report },
  });
});

void test("a rejected or failed report never throws", async () => {
  // Convex answers function errors with HTTP 200 and an error status.
  for (const reply of [
    () => Response.json({ status: "error", errorMessage: "missing" }),
    () => new Response("down", { status: 503 }),
    () => {
      throw new TypeError("fetch failed");
    },
  ]) {
    const { problem } = await withReply(reply);
    assert.ok(problem);
    assert.ok(!problem.includes("test-value"));
  }
});
