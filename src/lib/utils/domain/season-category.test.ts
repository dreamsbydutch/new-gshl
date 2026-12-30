import assert from "node:assert/strict";
import test from "node:test";
import { findSeasonCategoryKey, seasonCategoryKey } from "./season-category";

void test("full names, separators and symbols resolve to stat keys", () => {
  for (const [name, key] of [
    ["Goals", "G"],
    ["assists", "A"],
    ["Points", "P"],
    ["Goals Against Average", "GAA"],
    ["goals_against_average", "GAA"],
    ["GOALS-AGAINST", "GA"],
    ["Power-Play Points", "PPP"],
    ["+/-", "PM"],
    ["Plus/Minus", "PM"],
    ["SV%", "SVP"],
    [" gaa ", "GAA"],
    ["PIM", "PIM"],
  ] as const)
    assert.equal(seasonCategoryKey(name), key);
});

void test("unknown categories throw instead of disabling scoring", () => {
  for (const name of ["Faceoffs", "", "GGA"]) {
    assert.throws(() => seasonCategoryKey(name), /Unknown season category/);
    assert.equal(findSeasonCategoryKey(name), null);
  }
});
