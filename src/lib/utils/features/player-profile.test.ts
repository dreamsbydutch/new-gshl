import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPlayerProfileStat, playerHeadshotUrl } from "./player-profile";

void test("player profile stats distinguish missing values from recorded zeroes", () => {
  for (const value of [null, undefined, "", "  ", "unavailable", NaN]) {
    assert.equal(formatPlayerProfileStat(value, 3), "—");
  }
  assert.equal(formatPlayerProfileStat(0, 3), "0.000");
  assert.equal(formatPlayerProfileStat("0"), "0");
  assert.equal(formatPlayerProfileStat("0.956", 3), "0.956");
});

void test("NHL portraits use only a valid NHL player ID", () => {
  assert.equal(
    playerHeadshotUrl("8478402"),
    "https://assets.nhle.com/mugs/nhl/latest/8478402.png",
  );
  for (const id of [undefined, null, "", "../other", "not-an-id"])
    assert.equal(playerHeadshotUrl(id), null);
});
