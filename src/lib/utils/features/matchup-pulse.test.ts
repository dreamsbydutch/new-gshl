import assert from "node:assert/strict";
import test from "node:test";

import { selectSwingCategories } from "./matchup-pulse";

void test("selectSwingCategories prioritizes tied categories then close margins", () => {
  const pills = selectSwingCategories(
    [
      {
        key: "SOG",
        label: "SOG",
        awayValue: "63",
        homeValue: "47",
        winner: "away",
      },
      {
        key: "A",
        label: "A",
        awayValue: "12",
        homeValue: "11",
        winner: "away",
      },
      {
        key: "G",
        label: "G",
        awayValue: "11",
        homeValue: "11",
        winner: "tie",
      },
      {
        key: "GAA",
        label: "GAA",
        awayValue: "2.77",
        homeValue: "2.50",
        winner: "home",
      },
      {
        key: "HIT",
        label: "HIT",
        awayValue: "15",
        homeValue: "24",
        winner: "home",
      },
    ],
    "OXF",
    "POO",
  );

  assert.deepEqual(
    pills.map((p) => [p.key, p.marginLabel]),
    [
      ["G", "Tied 11"],
      ["GAA", "POO -0.27"],
      ["A", "OXF +1"],
    ],
  );
});
