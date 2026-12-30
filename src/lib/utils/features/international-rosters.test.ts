import assert from "node:assert/strict";
import test from "node:test";
import {
  projectRosters,
  projectedCountry,
  rosterCountry,
  type Candidate,
} from "./international-rosters";

void test("national rosters take priority over birthplace, including combined-team players", () => {
  assert.deepEqual(projectedCountry(8477939, "CAN"), {
    country: "Sweden",
    estimatedCountry: false,
  });
  assert.equal(projectedCountry(8481581, "USA").country, "Canada");
  assert.equal(projectedCountry(8483445, "SWE").country, "USA");
  assert.equal(projectedCountry(8477444, "AUT").country, "Sweden");
  assert.equal(projectedCountry(8482745, null).country, "Canada");
  assert.deepEqual(projectedCountry(0, "CAN"), {
    country: "Canada",
    estimatedCountry: true,
  });
  assert.equal(projectedCountry(0, null).country, null);
});

function pool(position: string, count: number): Candidate[] {
  return Array.from({ length: count }, (_, i) => ({
    id: position + i,
    playerName: position + i,
    position,
    positions: [["LW", "C", "RW"][i % 3]!],
    hand: i % 2 ? "R" : "L",
    nhlTeam: ["TOR"],
    rating: 100 - i,
  }));
}
void test("two distinct top-21 teams with ranked lines, pairs and goalies", () => {
  const players = Object.freeze(
    [...pool("F", 26), ...pool("D", 14), ...pool("G", 8)].reverse(),
  );
  const teams = projectRosters(players);
  const ids = new Set<string>();
  teams.forEach((team, i) => {
    assert.equal(team.count, 21);
    assert.deepEqual(
      team.forwards.map((c) => c.players[0]?.id),
      ["F" + i * 12, "F" + (i * 12 + 1), "F" + (i * 12 + 2)],
    );
    assert.deepEqual(
      team.defence.map((c) => c.players[0]?.id),
      ["D" + i * 6, "D" + (i * 6 + 1)],
    );
    assert.equal(team.goalies[0]?.id, "G" + i * 3);
    for (const col of [...team.forwards, ...team.defence])
      for (const p of col.players) {
        assert.equal(p.adjusted, false);
        ids.add(p.id);
      }
    for (const g of team.goalies) ids.add(g.id);
  });
  assert.equal(ids.size, 42);
});
void test("pure centres move to their shooting side behind the top four centres", () => {
  const teams = projectRosters(
    pool("F", 6).map((p) => ({ ...p, positions: ["C"] })),
  );
  assert.deepEqual(
    teams[0]?.forwards[1]?.players.map((p) => p.id),
    ["F0", "F1", "F2", "F3"],
  );
  assert.equal(
    teams[0]?.forwards.flatMap((c) => c.players).filter((p) => p.adjusted)
      .length,
    0,
  );
  assert.equal(teams[0]?.forwards[0]?.players[0]?.id, "F4");
  assert.equal(teams[0]?.forwards[2]?.players[0]?.id, "F5");
  assert.equal(teams[1]?.count, 0);
});
void test("dual eligibility allows natural lines and explicit defensive side wins over shot", () => {
  const candidates = pool("F", 12);
  candidates[0]!.positions = ["C", "LW"];
  const [team] = projectRosters([
    ...candidates,
    { ...pool("D", 1)[0]!, positions: ["RD"] },
  ]);
  assert.equal(team?.defence[1]?.players[0]?.id, "D0");
  assert.equal(team?.forwards[1]?.players[0]?.id, "F0");
  assert.equal(rosterCountry(" ca "), "Canada");
  assert.equal(rosterCountry("SUI"), rosterCountry("CHE"));
  assert.equal(rosterCountry(null), null);
});
void test("balance scarce centres across both lineups before using a winger at centre", () => {
  const players = pool("F", 25).map((p, i) => ({
    ...p,
    positions: [i < 8 ? "C" : i % 2 ? "LW" : "RW"],
  }));
  const teams = projectRosters(players);
  for (const team of teams) {
    assert.equal(team.forwards[1]?.players.length, 4);
    assert.ok(team.forwards[1]?.players.every((p) => !p.adjusted));
    assert.ok(
      !team.forwards.flatMap((c) => c.players).some((p) => p.id === "F24"),
    );
  }
  const scarce = projectRosters(players.slice(5, 17))[0]!;
  assert.equal(scarce.forwards[1]?.players.filter((p) => p.adjusted).length, 1);
  assert.equal(scarce.forwards[1]?.players.at(-1)?.id, "F16");
});
