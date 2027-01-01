import assert from "node:assert/strict";
import test from "node:test";
import {
  nhlLeaderSchema,
  indexDraftRosterNhlStats,
  getNHLLeaderStat,
  formatNHLLeaderStat,
} from "./nhl-leaders";
const player = (id: number, seconds: number, games: number) =>
  nhlLeaderSchema.parse({
    id,
    name: "Player",
    team: "TOR",
    stats: {
      GP: games,
      G: 0,
      A: 0,
      P: 0,
      SOG: 0,
      PPP: 0,
      HIT: 0,
      BLK: 0,
      TOI: seconds,
      W: id,
      GA: id,
      GAA: id,
      SV: 0,
      SA: 0,
      SVP: 0.9,
    },
  });
void test("draft roster joins official stats by NHL ID and preserves zeros and goalie precision", () => {
  const result = indexDraftRosterNhlStats(
    {
      seasonId: 20262027,
      skaters: [player(1, 60, 1)],
      goalies: [player(2, 60, 1)],
    },
    [
      { id: "skater", nhlApiId: "1" },
      { id: "goalie", nhlApiId: "2" },
      { id: "unlinked" },
    ],
  );
  assert.equal(result.get("skater")?.P, "0");
  assert.equal(result.get("goalie")?.SVP, "0.900");
  assert.equal(result.get("goalie")?.GAA, "2.00");
  assert.equal(result.has("unlinked"), false);
});

void test("TOI displays and sorts per game while keeping total seconds for qualification", () => {
  const players = [player(1, 12000, 10), player(2, 5400, 2)];
  assert.equal(
    formatNHLLeaderStat("TOI", getNHLLeaderStat(players[0]!, "TOI")),
    "20:00",
  );
  assert.equal(
    formatNHLLeaderStat("TOI", getNHLLeaderStat(players[1]!, "TOI")),
    "45:00",
  );
  assert.equal(getNHLLeaderStat(player(3, 0, 0), "TOI"), null);
  assert.equal(players[0]?.stats.TOI, 12000);
});
