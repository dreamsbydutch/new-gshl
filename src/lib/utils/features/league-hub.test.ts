import assert from "node:assert/strict";
import test from "node:test";
import {
  getLeagueHubTabs,
  LEAGUE_HUB_SECTIONS,
  resolveLeagueHubLocation,
} from "./league-hub";

void test("every League tab highlights itself when opened", () => {
  for (const { key, href } of LEAGUE_HUB_SECTIONS) {
    const [pathname = "", search = ""] = href.split("?");
    assert.equal(resolveLeagueHubLocation(pathname, search).section, key);
    for (const tab of getLeagueHubTabs(key, true) ?? []) {
      const [path = "", query = ""] = tab.href.split("?");
      assert.deepEqual(resolveLeagueHubLocation(path, query), {
        section: key,
        tab: tab.key,
      });
    }
  }
});

void test("nested and default League addresses keep their section", () => {
  assert.equal(resolveLeagueHubLocation("/headlines/abc").section, "news");
  assert.equal(resolveLeagueHubLocation("/draft/my-team").tab, "liveDraft");
  assert.equal(resolveLeagueHubLocation("/leagueoffice").tab, "draftClasses");
  assert.equal(
    resolveLeagueHubLocation("/draft-roster-board").section,
    "overview",
  );
});

void test("the mock draft appears only while one is available", () => {
  assert.equal(getLeagueHubTabs("draft")?.length, 2);
  assert.equal(getLeagueHubTabs("draft", true)?.length, 3);
  assert.equal(getLeagueHubTabs("rulebook"), null);
});
