import assert from "node:assert/strict";
import test from "node:test";
import { migrateNavigationState } from "./navigation-state";

void test("returning visitors lose the saved season and week but keep their views", () => {
  assert.deepEqual(
    migrateNavigationState({
      selectedSeasonId: "11",
      selectedWeekId: "240",
      selectedOwnerId: "1",
      selectedStandingsType: "power",
    }),
    { selectedStandingsType: "power" },
  );
  assert.deepEqual(migrateNavigationState({ selectedOwnerId: "7" }), {
    selectedOwnerId: "7",
  });
});

void test("unreadable saved state falls back to the defaults", () => {
  assert.deepEqual(migrateNavigationState(null), {});
  assert.deepEqual(migrateNavigationState("bad"), {});
});
