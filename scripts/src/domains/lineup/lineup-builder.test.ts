import assert from "node:assert/strict";
import test from "node:test";
import { getLineupBuilder } from "./lineup-builder";
import {
  matchLineup,
  lineupSlots,
} from "../../../../src/lib/utils/domain/lineup";

void test("full lineup fills around flexible players, pins historical starts and optionally repositions them", async () => {
  const b = await getLineupBuilder();
  const slots = lineupSlots(["LW", "C"]);
  const flex = {
    playerId: "a",
    dailyPos: "BN",
    nhlPos: ["LW", "C"],
    Rating: 90,
    GP: 1,
  };
  const wing = {
    playerId: "b",
    dailyPos: "BN",
    nhlPos: ["LW"],
    Rating: 80,
    GP: 0,
  };
  assert.deepEqual(
    b.optimizeLineup([flex, wing], slots).map((r) => r.fullPos),
    ["C", "LW"],
  );
  const played = [
    { ...flex, dailyPos: "LW" },
    { ...wing, GP: 1 },
  ];
  const pinned = b.optimizeLineup(played, slots);
  assert.deepEqual(
    pinned.map((r) => r.fullPos),
    ["LW", "BN"],
  );
  assert.deepEqual(
    pinned.map((r) => r.bestPos),
    ["C", "LW"],
  );
  assert.deepEqual(
    b.optimizeLineup(played, slots, "retain-starters").map((r) => r.fullPos),
    ["C", "LW"],
  );
  assert.throws(
    () =>
      b.optimizeLineup(
        played.map((r) => ({ ...r, dailyPos: "LW" })),
        slots,
      ),
    /reserve/,
  );
  assert.throws(() => b.findBestLineup([wing, wing]), /Duplicate/);
  const [util] = b.optimizeLineup([{ ...flex, nhlPos: [], dailyPos: "Util" }]);
  assert.equal(util?.BS, "");
  assert.equal(util?.bestPos, "Util");
});

void test("small reset pools match exhaustive coverage and score across input orders", () => {
  const slots = lineupSlots(["LW", "C", "Util"]);
  const options = [["LW"], ["C"], ["LW", "C"], ["G"]];
  for (let seed = 0; seed < 256; seed++) {
    const players = [-1, 0, 8, 8].map((rating, i) => ({
      id: String(i),
      rating,
      positions: options[(seed >> (2 * i)) & 3]!,
    }));
    let best = [0, 0];
    function visit(i: number, mask: number, count: number, score: number) {
      if (i === players.length) {
        if (count > best[0]! || (count === best[0] && score > best[1]!))
          best = [count, score];
        return;
      }
      visit(i + 1, mask, count, score);
      const p = players[i]!;
      slots.forEach((slot, j) => {
        if (
          !(mask & (1 << j)) &&
          p.positions.some((pos) => slot.eligiblePositions.includes(pos))
        )
          visit(i + 1, mask | (1 << j), count + 1, score + p.rating);
      });
    }
    visit(0, 0, 0, 0);
    const result = matchLineup(players, slots);
    assert.deepEqual(result, matchLineup([...players].reverse(), slots));
    assert.deepEqual(
      [
        result.size,
        players.reduce((sum, p) => sum + (result.has(p.id) ? p.rating : 0), 0),
      ],
      best,
    );
  }
});

void test("reset eligibility excludes historical evidence, aliases and natural slots are stable", async () => {
  const b = await getLineupBuilder();
  const player = { playerId: "p", dailyPos: "LW", nhlPos: ["C"], GP: " 1 " };
  assert.deepEqual(b.findBestLineup([player], false, lineupSlots(["LW"])), {});
  assert.equal(b.optimizeLineup([player], lineupSlots(["LW"]))[0]?.GS, 1);
  assert.equal(
    b.findBestLineup([player], false, lineupSlots(["Util", "C"])).p,
    "C",
  );
  assert.equal(
    b.optimizeLineup(
      [{ ...player, dailyPos: "UTIL" }],
      [{ position: "UTIL", eligiblePositions: ["C"] }],
    )[0]?.fullPos,
    "Util",
  );
  assert.equal(
    b.optimizeLineup([{ ...player, dailyPos: "IL+" }], lineupSlots(["C"]))[0]
      ?.MS,
    1,
  );
});

void test("seeded legal assignments maximize played count, coverage, rating and tied starters in every mode", () => {
  let seed = 20261231;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const slots = lineupSlots(["LW", "C", "Util", "G"]);
  for (let sample = 0; sample < 150; sample++) {
    const players = Array.from({ length: 6 }, (_, i) => {
      const starter = i < 2 && random(2) ? slots[i]!.position : undefined;
      return {
        id: String(i),
        starter,
        played: !!starter || !!random(2),
        rating: random(7) - 3,
        positions: [["LW"], ["C"], ["LW", "C"], ["G"], ["D"]][random(5)]!,
      };
    });
    for (const mode of [
      "pin-slots",
      "retain-starters",
      "full-reset",
    ] as const) {
      const score = (chosen: typeof players) => [
        chosen.filter((p) => p.played).length,
        chosen.length,
        chosen.reduce((s, p) => s + p.rating, 0),
        chosen.filter((p) => p.starter).length,
      ];
      let best = [-1];
      function search(i: number, used: number, chosen: typeof players) {
        if (i === players.length) {
          const value = score(chosen);
          const j = value.findIndex((n, k) => n !== best[k]);
          if (j >= 0 && value[j]! > best[j]!) best = value;
          return;
        }
        const p = players[i]!;
        if (!p.starter || mode === "full-reset") search(i + 1, used, chosen);
        slots.forEach((slot, j) => {
          if (used & (1 << j)) return;
          if (
            slot.position !== p.starter &&
            ((mode === "pin-slots" && p.starter) ||
              !p.positions.some((pos) => slot.eligiblePositions.includes(pos)))
          )
            return;
          search(i + 1, used | (1 << j), [...chosen, p]);
        });
      }
      search(0, 0, []);
      const result = matchLineup(players, slots, mode);
      assert.deepEqual(score(players.filter((p) => result.has(p.id))), best);
      assert.deepEqual(
        result,
        matchLineup([...players].reverse(), slots, mode),
      );
      for (const p of players)
        if (p.starter && mode !== "full-reset") {
          assert.ok(result.has(p.id));
          if (mode === "pin-slots") assert.equal(result.get(p.id), p.starter);
        }
    }
  }
});
