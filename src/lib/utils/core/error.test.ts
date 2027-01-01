import assert from "node:assert/strict";
import test from "node:test";
import { isOutdatedAppError } from "./error";

void test("recognizes files missing after a release", () => {
  const named = new Error("x");
  named.name = "ChunkLoadError";
  assert.equal(isOutdatedAppError(named), true);
  for (const message of [
    "Loading chunk 42 failed.",
    "Loading CSS chunk app_x failed",
    "Failed to load chunk /_next/static/chunks/a.js",
    "Failed to fetch dynamically imported module: /a.js",
  ])
    assert.equal(isOutdatedAppError(new Error(message)), true, message);
  assert.equal(isOutdatedAppError(new Error("Server Error")), false);
  assert.equal(isOutdatedAppError("Loading chunk 42 failed"), false);
});
