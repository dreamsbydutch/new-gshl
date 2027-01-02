import assert from "node:assert/strict";
import test from "node:test";

import {
  getDefaultTeamJerseyUrls,
  resolveTeamJerseyUrl,
} from "./team-jersey";

void test("getDefaultTeamJerseyUrls returns built-in paths for active franchises", () => {
  assert.deepEqual(getDefaultTeamJerseyUrls("RUD"), {
    homeJerseyUrl: "/jerseys/rud-home.svg",
    awayJerseyUrl: "/jerseys/rud-away.svg",
  });
  assert.deepEqual(getDefaultTeamJerseyUrls("flsh"), {
    homeJerseyUrl: "/jerseys/flsh-home.svg",
    awayJerseyUrl: "/jerseys/flsh-away.svg",
  });
  assert.deepEqual(getDefaultTeamJerseyUrls("LEGACY"), {
    homeJerseyUrl: null,
    awayJerseyUrl: null,
  });
});

void test("resolveTeamJerseyUrl prefers stored URLs and falls back to built-ins", () => {
  assert.equal(
    resolveTeamJerseyUrl(
      {
        abbr: "RUD",
        homeJerseyUrl: "https://cdn.example.com/rud-custom-home.svg",
        awayJerseyUrl: null,
      },
      "home",
    ),
    "https://cdn.example.com/rud-custom-home.svg",
  );
  assert.equal(
    resolveTeamJerseyUrl(
      {
        abbr: "RUD",
        homeJerseyUrl: "https://cdn.example.com/rud-custom-home.svg",
        awayJerseyUrl: null,
      },
      "away",
    ),
    "/jerseys/rud-away.svg",
  );
  assert.equal(resolveTeamJerseyUrl({ abbr: "OLD" }, "home"), null);
  assert.equal(resolveTeamJerseyUrl(null, "away"), null);
});
