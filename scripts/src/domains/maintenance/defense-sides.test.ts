import assert from "node:assert/strict";
import test from "node:test";
import {
  assessDefense,
  defenseGames,
  planDefenseUpdates,
  selectDefenseSides,
} from "./defense-sides";

const sample = (left: number, right: number, unknown = 0) =>
  assessDefense(
    Array.from({ length: left + right + unknown }, (_, id) => ({
      id,
      date: "2026-12-30",
      side:
        id < left
          ? ("LD" as const)
          : id < left + right
            ? ("RD" as const)
            : undefined,
    })),
  );
const pick = (
  row: ReturnType<typeof sample> | undefined,
  shoots?: string,
  prior: ReturnType<typeof sample>[] = [],
) => {
  const { sides, source } = selectDefenseSides(row, prior, shoots);
  return sides.join("/") + " " + source;
};

test("preview pairs give sides to dressed defensemen only", () => {
  const spot = (playerId: number, positionCode: string, name: string) => ({
    playerId,
    positionCode,
    firstName: { default: name.split(" ")[0] },
    lastName: { default: name.split(" ")[1] },
  });
  const rows = defenseGames(
    {
      id: 1,
      gameDate: "2026-12-30",
      gameState: "OFF",
      plays: [],
      rosterSpots: [
        spot(1, "D", "Left One"),
        spot(2, "D", "Right Two"),
        spot(3, "L", "Fourth Liner"),
        spot(4, "D", "Seventh Man"),
        spot(5, "D", "Late Scratch"),
      ],
    },
    "**Team projected lineup**\n\nA B -- C D -- E F\n\nFourth Liner -- Other Forward\n\nLeft One -- Right Two\n\nSeventh Man\n\n***Scratched:** Late Scratch -- Nobody*",
  );
  assert.deepEqual(
    rows.map((r) => [r.nhlApiId, r.game.side]),
    [
      ["1", "LD"],
      ["2", "RD"],
      ["4", undefined],
      ["5", undefined],
    ],
  );
});
test("actual pairings beat the shooting hand", () => {
  assert.equal(pick(sample(0, 32), "L"), "RD current");
  assert.equal(pick(sample(29, 11), "L"), "LD current");
});
test("two sides need 12 games and 30%, with a stable order", () => {
  assert.equal(pick(sample(28, 12), "L"), "LD/RD current");
  assert.equal(pick(sample(14, 26), "L"), "RD/LD current");
  assert.equal(pick(sample(18, 19), "L"), "LD/RD current");
  assert.equal(pick(sample(19, 18), "L"), "LD/RD current");
  assert.equal(pick(sample(19, 18), "R"), "RD/LD current");
});
test("thin samples use past seasons, then a clear side, then the hand", () => {
  assert.equal(pick(sample(2, 2), "L", [sample(0, 40)]), "RD history");
  assert.equal(pick(sample(0, 8), "L", [sample(40, 0)]), "RD provisional");
  assert.equal(pick(sample(4, 0), "R"), "RD shoots");
  assert.equal(pick(sample(12, 0, 20), "R"), "RD shoots");
  assert.equal(pick(undefined, undefined), " none");
});
test("publication covers active defensemen, touches one field and converges", () => {
  const row = { nhlApiId: "7", name: "Test", ...sample(0, 40) };
  const d = {
    id: "d",
    nhlApiId: "7",
    isActive: true,
    posGroup: "D",
    handedness: "L",
  };
  const players = [
    d,
    { ...d, id: "f", nhlApiId: "8", posGroup: "F" },
    { ...d, id: "x", nhlApiId: "9", isActive: false },
    { ...d, id: "u", nhlApiId: "10", handedness: null },
  ];
  const { updates } = planDefenseUpdates(players, [row], []);
  assert.deepEqual(updates, [
    { id: "d", before: [], data: { defenseSides: ["RD"] } },
  ]);
  assert.deepEqual(
    planDefenseUpdates([{ ...d, ...updates[0].data }], [row], []).updates,
    [],
  );
  assert.deepEqual(
    planDefenseUpdates([d, { ...d, id: "e" }], [row], []).updates.map(
      (u) => u.data.defenseSides,
    ),
    [["LD"], ["LD"]],
  );
});
