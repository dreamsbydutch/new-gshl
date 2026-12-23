import { cardStatsVisibility } from "./best-ball-roster";
import assert from "node:assert/strict";
import test from "node:test";
import type { PlayerPosition } from "@gshl-types";
import {
  appearanceLimits,
  arrangeRoster,
  compareRosterTalent,
  planMove,
  waiverFitsLineup,
} from "./best-ball-roster";

function group(pos: PlayerPosition, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: pos + i,
    nhlPos: [pos],
  }));
}
const full = [
  ...group("C", 3),
  ...group("LW", 3),
  ...group("RW", 3),
  ...group("D", 4),
  ...group("G", 2),
];
const ids = full.map((p) => p.id);

void test("line order and talent ties ignore changes to season performance", () => {
  const players = full.map((p, index) => ({
    ...p,
    overallRating: 90 - index,
    seasonRating: index,
  }));
  const changed = players
    .map((p) => ({ ...p, seasonRating: 100 - p.seasonRating }))
    .reverse();
  const order = (roster: typeof players) =>
    arrangeRoster(roster).main.map((slot) => slot.player?.id);
  assert.deepEqual(order(players), order(changed));
  assert.deepEqual(order(players).slice(0, 3), ["LW0", "C0", "RW0"]);
  assert.deepEqual(order(players).slice(9), [
    "D0",
    "D1",
    "D2",
    "D3",
    "G0",
    "G1",
  ]);
  const tied = players.map((p) => ({ ...p, overallRating: 70 }));
  assert.deepEqual(
    [...tied].sort(compareRosterTalent).map((p) => p.id),
    [...ids].sort(),
  );
});

void test("waiver replacements must fit the remaining lineup, including flexible positions", () => {
  assert.equal(waiverFitsLineup(full, ids, ["G"]), false);
  assert.equal(waiverFitsLineup(full, ids, ["G"], "G1"), true);
  assert.equal(waiverFitsLineup(full, ids, ["G"], "C0"), false);
  assert.equal(waiverFitsLineup(full, ids.slice(0, -1), ["G"]), true);
  const flexible = full.map((p) =>
    p.id === "C0" ? { ...p, nhlPos: ["C", "LW"] as PlayerPosition[] } : p,
  );
  assert.equal(waiverFitsLineup(flexible, ids, ["C"], "LW0"), true);
});

void test("optimizes all nine forwards again when a center overtakes a wing", () => {
  const forwards = [
    { id: "flex", nhlPos: ["LW", "C"] as PlayerPosition[], overallRating: 99 },
    ...group("LW", 2).map((p, i) => ({ ...p, overallRating: 95 - i * 10 })),
    ...group("C", 2).map((p, i) => ({ ...p, overallRating: 90 - i * 10 })),
    { id: "depth", nhlPos: ["LW", "C"] as PlayerPosition[], overallRating: 70 },
    ...group("RW", 3).map((p, i) => ({ ...p, overallRating: 88 - i * 10 })),
  ].reverse();
  const order = (rows: typeof forwards) =>
    arrangeRoster(rows)
      .main.slice(0, 9)
      .map((s) => s.player?.id);
  assert.deepEqual(order(forwards), [
    "LW0",
    "flex",
    "RW0",
    "LW1",
    "C0",
    "RW1",
    "depth",
    "C1",
    "RW2",
  ]);
  const rerated = forwards.map((p) =>
    p.id === "C0" ? { ...p, overallRating: 98 } : p,
  );
  assert.deepEqual(order(rerated), [
    "flex",
    "C0",
    "RW0",
    "LW0",
    "C1",
    "RW1",
    "LW1",
    "depth",
    "RW2",
  ]);
});

void test("pairs defenders by strength, favors natural sides and puts the better goalie left", () => {
  const players = [
    ...group("D", 4).map((p, i) => ({
      ...p,
      overallRating: [75, 95, 88, 80][i],
      handedness: ["R", "R", "L", "L"][i],
    })),
    ...group("G", 2).map((p, i) => ({ ...p, overallRating: 80 + i })),
  ];
  assert.deepEqual(
    arrangeRoster(players)
      .main.slice(9)
      .map((s) => s.player?.id),
    ["D2", "D1", "D3", "D0", "G1", "G0"],
  );
  const short = arrangeRoster(players.slice(0, 1));
  assert.equal(short.main[9]?.player, null);
  assert.equal(short.main[10]?.player?.id, "D0");
});

void test("a promoted defender immediately joins the top pair without promoting another reserve", () => {
  const players = [...full, ...group("D", 6).slice(4)].map((p) => ({
    ...p,
    overallRating: p.id === "D5" ? 99 : p.id === "D4" ? 96 : 80,
  }));
  const next = planMove(players, ids, 0, ["D4"], ["D1"]);
  assert.ok(next);
  const { main } = arrangeRoster(players.filter((p) => next.includes(p.id)));
  assert.equal(main[9]?.player?.id, "D4");
  assert.ok(!main.some((s) => s.player?.id === "D5"));
});

void test("a dual-position player moves to the wing to make room for a third center", () => {
  const roster = arrangeRoster([
    { id: "flex", nhlPos: ["C", "LW"] as PlayerPosition[] },
    ...group("C", 3),
  ]);
  assert.equal(roster.reserves.length, 0);
  assert.equal(
    roster.main.find((slot) => slot.player?.id === "flex")?.position,
    "LW",
  );
  assert.equal(roster.main.filter((slot) => slot.player).length, 4);
});

const team = [...full, ...group("D", 12).slice(4)];
void test("one through four pairs are exchanged together within the remaining budget", () => {
  assert.equal(arrangeRoster(team).reserves.length, 8);
  for (let count = 1; count <= 4; count++) {
    const up = team.slice(15, 15 + count).map((p) => p.id);
    const down = full.slice(9, 9 + count).map((p) => p.id);
    const before = [...ids];
    const result = planMove(team, ids, 4 - count, up, down);
    assert.deepEqual(result, [
      ...ids.filter((id) => !down.includes(id)),
      ...up,
    ]);
    assert.equal(planMove(team, ids, 5 - count, up, down), null);
    assert.deepEqual(ids, before);
  }
});

void test("rejects partial, duplicate, wrong-tier and invalid exchanges even with vacancies", () => {
  const short = team.filter((p) => p.id !== "G1" && p.id !== "D11");
  const current = ids.filter((id) => id !== "G1");
  for (const [up, down] of [
    [[], []],
    [["D4"], []],
    [[], ["D0"]],
    [["D4", "D5"], ["D0"]],
    [
      ["D4", "D4"],
      ["D0", "D1"],
    ],
    [
      ["D4", "D5"],
      ["D0", "D0"],
    ],
    [["D0"], ["D0"]],
    [["D4"], ["D5"]],
    [["missing"], ["D0"]],
    [
      ["D4", "D5"],
      ["D0", "G0"],
    ],
    [
      ["D4", "D5", "D6", "D7", "D8"],
      ["D0", "D1", "D2", "D3", "C0"],
    ],
  ] as const)
    assert.equal(planMove(short, current, 0, up, down), null);
});

void test("validates the entire swap without requiring pairwise position matches", () => {
  const mixed = [...full, ...group("G", 3).slice(2), ...group("C", 4).slice(3)];
  assert.ok(planMove(mixed, ids, 2, ["G2", "C3"], ["C0", "G0"]));
});

void test("appearance ceilings follow NHL game days, including extended matchups", () => {
  assert.deepEqual(appearanceLimits(7), {
    Skaters: 45,
    C: 14,
    LW: 12,
    RW: 12,
    D: 18,
  });
  assert.deepEqual(appearanceLimits(10), {
    Skaters: 65,
    C: 20,
    LW: 17,
    RW: 17,
    D: 26,
  });
});

void test("only open waiver cards default to stats when both details are off", () => {
  for (const schedule of [true, false]) {
    for (const stats of ["off", "stats", "ranks"] as const) {
      const visible = { schedule, stats };
      const roster = stats !== "off";
      assert.deepEqual(cardStatsVisibility(visible, false), {
        roster,
        waivers: false,
      });
      assert.deepEqual(cardStatsVisibility(visible, true), {
        roster,
        waivers: stats === "off" ? !schedule : true,
      });
    }
  }
});

void test("pending bids cannot share a starter opening or a conditional drop", () => {
  const bid = { tier: "main", positions: ["G"], playerId: "pending" } as const;
  assert.equal(
    waiverFitsLineup(full, ids.slice(0, -1), ["G"], undefined, [bid]),
    false,
  );
  assert.equal(
    waiverFitsLineup(full, ids, ["G"], "G1", [{ ...bid, dropId: "G1" }]),
    false,
  );
  assert.equal(
    waiverFitsLineup(full, ids, ["G"], "G1", [{ ...bid, dropId: "G0" }]),
    true,
  );
});
