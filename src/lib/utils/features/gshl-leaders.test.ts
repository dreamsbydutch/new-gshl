import assert from "node:assert/strict";
import test from "node:test";

import { formatPlayerStatValue } from "./gshl-leaders";

void test("formats GSHL leader values by category", () => {
  assert.equal(formatPlayerStatValue(42, "G"), "42");
  assert.equal(formatPlayerStatValue(2.156, "GAA"), "2.16");
  assert.equal(formatPlayerStatValue(0.9234, "SVP"), ".923");
  assert.equal(formatPlayerStatValue(88.46, "Rating"), "88.5");
});
