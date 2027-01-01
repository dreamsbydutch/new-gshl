import assert from "node:assert/strict";
import { test } from "node:test";
import { entryRedirect } from "./entry-redirect";

const go = (path: string, cookies: string[] = []) => {
  const { pathname, search } = new URL(path, "https://example.test");
  return entryRedirect({ pathname, search }, cookies);
};

void test("signed-out visitors go to sign-in and return to the same page", () => {
  assert.equal(
    go("/leagueoffice?view=history&season=s"),
    "/signin?callbackUrl=%2Fleagueoffice%3Fview%3Dhistory%26season%3Ds",
  );
  for (const path of ["/admin", "/nhl", "/draft/my-team", "/records"])
    assert.match(go(path) ?? "", /^\/signin\?/);
  assert.equal(go("/nhl/matchup/2026020001"), null);
  assert.equal(go("/signin"), null);
  assert.match(go("/nhl", ["authjs.callback-url"]) ?? "", /^\/signin\?/);
});

void test("a session cookie lets the page check the account", () => {
  for (const name of [
    "authjs.session-token",
    "__Secure-authjs.session-token",
    "__Secure-authjs.session-token.0",
  ])
    assert.equal(go("/leagueoffice", [name]), null);
});

void test("old addresses go straight to their new pages", () => {
  assert.equal(go("/players?x=1"), "/stats");
  assert.equal(go("/rules"), "/rulebook");
  assert.equal(go("/leagueoffice?view=rules"), "/rulebook");
  assert.equal(go("/draftboard?view=list"), "/draft?view=list");
});
