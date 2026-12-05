import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerTotalStatLine, Season } from "@gshl-types";
import { seasonPeerSnapshot } from "./player-season-peers";

void test("goalie ranks use counted regular-season peers, preserve ties and exclude missing stats", () => {
  const season = {
    id: "s",
    year: 2025,
    categories: ["W", "GAA", "SV%", "G"],
  } as Season;
  const row = (playerId: string, extra: Partial<PlayerTotalStatLine> = {}) =>
    ({
      playerId,
      seasonId: "s",
      seasonType: "RS",
      posGroup: "G",
      GS: "3",
      W: "0",
      GAA: "2",
      SVP: "",
      ...extra,
    }) as PlayerTotalStatLine;
  const rows = [
    row("a"),
    row("b", { GAA: "3" }),
    row("c", { W: "1", GAA: "1" }),
    row("d", { posGroup: "D" }),
    row("e", { seasonType: "PO" }),
    row("f", { GS: "0" }),
  ];
  const snapshot = seasonPeerSnapshot(rows, "a", season);
  assert.deepEqual(
    snapshot?.categories.map((c) => [c.label, c.result?.rank, c.result?.count]),
    [
      ["W", 2, 3],
      ["GAA", 2, 3],
      ["SV%", undefined, undefined],
    ],
  );
  assert.equal(snapshot?.rating, null);
  assert.equal(seasonPeerSnapshot(rows, "f", season), null);
});
