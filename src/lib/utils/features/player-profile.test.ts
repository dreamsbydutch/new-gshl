import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPlayerProfileStat } from "./player-profile";

void test("player profile stats distinguish missing values from recorded zeroes", () => {
  for (const value of [null, undefined, "", "  ", "unavailable", NaN]) {
    assert.equal(formatPlayerProfileStat(value, 3), "—");
  }
  assert.equal(formatPlayerProfileStat(0, 3), "0.000");
  assert.equal(formatPlayerProfileStat("0"), "0");
  assert.equal(formatPlayerProfileStat("0.956", 3), "0.956");
});
