import assert from "node:assert/strict";
import test from "node:test";
import type {
  PlayerTotalStatLine,
  PlayerNHLStatLine,
  Season,
} from "@gshl-types";
import {
  seasonPeerSnapshot,
  nhlSeasonPeerSnapshot,
} from "./player-season-peers";
import { indexPeerFields } from "./nhl-peer-index";
import { indexRosterRatings } from "./roster-categories";
import { sampleStatus } from "../domain/sample-status";

void test("small NHL samples keep their grade without a rank", () => {
  assert.deepEqual(
    [0, null, 20, 21, 82].map((games) => sampleStatus(games, 82)),
    ["unplayed", "unplayed", "provisional", "qualified", "qualified"],
  );
  const season = { id: "s", categories: ["G"] } as Season;
  const row = (playerId: string, GP: string, seasonRating: string) =>
    ({
      playerId,
      seasonId: "s",
      posGroup: "F",
      GP,
      seasonRating: Number(seasonRating),
      G: "1",
    }) as PlayerNHLStatLine;
  const rows = [
    row("star", "80", "90"),
    row("mid", "40", "60"),
    row("callup", "2", "95"),
  ];
  const fields = indexPeerFields(
    rows.map((entry) => ({ ...entry })),
    "F",
  );
  for (const index of [undefined, fields]) {
    const rating = (id: string) =>
      nhlSeasonPeerSnapshot(rows, id, season, index)?.rating;
    assert.deepEqual(rating("star"), { value: 90, rank: 1, count: 2 });
    assert.deepEqual(rating("mid"), { value: 60, rank: 2, count: 2 });
    assert.deepEqual(rating("callup"), { value: 95, rank: null, count: null });
  }
  const lookup = indexRosterRatings("season", rows, []);
  assert.equal(lookup("star", null, "")?.rank, 1);
  assert.deepEqual(lookup("callup", null, ""), {
    value: 95,
    rank: null,
    group: "F",
  });
});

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
void test("NHL ranks use played same-position season lines independently of GSHL starts", () => {
  const season = { id: "s", categories: ["G"] } as Season;
  const row = (playerId: string, extra: Partial<PlayerNHLStatLine> = {}) =>
    ({
      playerId,
      seasonId: "s",
      posGroup: "F",
      GP: "10",
      GS: "0",
      seasonRating: 40,
      G: "2",
      ...extra,
    }) as PlayerNHLStatLine;
  const snapshot = nhlSeasonPeerSnapshot(
    [
      row("a"),
      row("b", { G: "5" }),
      row("c", { seasonRating: null, G: "0" }),
      row("d", { seasonId: "other" }),
      row("e", { GP: "0" }),
      row("f", { posGroup: "D" }),
    ],
    "a",
    season,
  );
  assert.deepEqual(snapshot?.rating, { value: 40, rank: 1, count: 2 });
  assert.deepEqual(snapshot?.categories[0]?.result, {
    value: 2,
    rank: 2,
    count: 3,
  });
});
