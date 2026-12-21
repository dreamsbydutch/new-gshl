import assert from "node:assert/strict";
import { test } from "node:test";
import { groupStats, statGroup } from "./stat-sections";
import { performanceColumns } from "./performances";

void test("mixed stat tables keep current scoring, usage, legacy and lineup stats together", () => {
  const input = Object.freeze([
    "Player",
    "Rating",
    "GP",
    "G",
    "A",
    "P",
    "PM",
    "PIM",
    "PPP",
    "SOG",
    "HIT",
    "BLK",
    "W",
    "GA",
    "GAA",
    "SV",
    "SA",
    "SVP",
    "SO",
    "MS",
    "MG",
    "BS",
    "IR",
    "ADD",
    "GS",
    "days",
    "Offer",
  ]);
  assert.deepEqual(
    groupStats(input, (key) => key),
    [
      "Player",
      "Rating",
      "GP",
      "GS",
      "days",
      "G",
      "A",
      "P",
      "PPP",
      "SOG",
      "HIT",
      "BLK",
      "W",
      "GA",
      "GAA",
      "SV",
      "SA",
      "SVP",
      "PM",
      "PIM",
      "SO",
      "MS",
      "BS",
      "ADD",
      "MG",
      "IR",
      "Offer",
    ],
  );
});

void test("display aliases match their source fields and preserve category values", () => {
  for (const [label, field] of [
    ["SV%", "SVP"],
    ["+/−", "PM"],
    ["+/-", "PM"],
    ["Adds", "ADD"],
    ["Roster days", "days"],
  ] as const) {
    assert.ok(statGroup(field));
    assert.equal(statGroup(label), statGroup(field));
  }
  const columns = ["W", "GAA", "SV%", "GA", "SV", "SA", "Rating"].map(
    (field, i) => ({
      field,
      i,
    }),
  );
  assert.deepEqual(
    groupStats(columns, (c) => c.field).map((c) => c.field),
    ["W", "GA", "GAA", "SV", "SA", "SV%", "Rating"],
  );
  assert.deepEqual(groupStats([], String), []);
});

void test("a selected sort stat cannot split a section or drop a column", () => {
  for (const kind of [
    "teamSeason",
    "teamWeek",
    "playerTotal",
    "playerNhl",
  ] as const) {
    const columns = performanceColumns(kind, "all", "GA");
    const grouped = groupStats(columns, (key) => key);
    assert.deepEqual([...grouped].sort(), [...columns].sort());
    const groups = grouped.map(statGroup);
    for (const name of [
      "usage",
      "skater",
      "goalie",
      "legacy",
      "saves",
      "management",
      "availability",
    ]) {
      const start = groups.indexOf(name);
      if (start !== -1)
        assert.ok(
          groups
            .slice(start, groups.lastIndexOf(name) + 1)
            .every((g) => g === name),
          kind + " " + name,
        );
    }
  }
});
