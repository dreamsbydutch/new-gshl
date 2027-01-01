import assert from "node:assert/strict";
import test from "node:test";
import { buildSignInHref } from "./auth-callback";

void test("sign-in returns to the page being read", () => {
  assert.equal(buildSignInHref("/stats"), "/signin?callbackUrl=%2Fstats");
  assert.equal(
    buildSignInHref("/schedule", "view=week&week=3"),
    "/signin?callbackUrl=%2Fschedule%3Fview%3Dweek%26week%3D3",
  );
  assert.equal(buildSignInHref("/signin", "callbackUrl=%2F"), "/signin");
});
