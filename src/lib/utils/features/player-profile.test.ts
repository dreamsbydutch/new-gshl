import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatPlayerProfileStat,
  playerHeadshotUrl,
  formatPlayerHeight,
  playerAge,
  playerBirthplace,
  playerCountryFlag,
} from "./player-profile";

void test("header bio formats measurements, fractional age and birthplace", () => {
  assert.equal(formatPlayerHeight(74), `6' 2"`);
  assert.equal(formatPlayerHeight(71), `5' 11"`);
  assert.equal(formatPlayerHeight(null), null);
  assert.equal(formatPlayerHeight(0), null);
  assert.equal(formatPlayerHeight(NaN), null);
  const now = Date.parse("2026-07-13T00:00:00Z");
  assert.equal(playerAge("1997-01-13", now), "29.5");
  assert.equal(playerAge(null, now), null);
  assert.equal(playerAge("invalid", now), null);
  assert.equal(playerAge("2027-01-01", now), null);
  assert.equal(playerBirthplace("Toronto", "Ontario"), "Toronto, ON");
  assert.equal(playerBirthplace("Stockholm"), "Stockholm");
  assert.equal(playerBirthplace(), null);
  assert.deepEqual(playerCountryFlag("CAN"), {
    src: "/flags/ca.png",
    name: "Canada",
  });
  assert.deepEqual(playerCountryFlag("Canada"), playerCountryFlag("CAN"));
  assert.deepEqual(playerCountryFlag(" us "), playerCountryFlag("USA"));
  assert.deepEqual(
    playerCountryFlag("Great Britain"),
    playerCountryFlag("GBR"),
  );
  assert.equal(playerCountryFlag("East Germany")?.src, "/flags/dd.png");
  assert.equal(playerCountryFlag("Yugoslavia")?.src, "/flags/yu.png");
  assert.equal(playerCountryFlag("Europe"), null);
  assert.equal(playerCountryFlag("North America"), null);
  assert.equal(playerCountryFlag("unknown"), null);
});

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
