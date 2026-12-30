import assert from "node:assert/strict";
import test from "node:test";
import {
  projectRosters,
  rosterCountry,
  type Candidate,
} from "./international-rosters";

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
void test("keep the top centres, mark forced wings and leave missing positions open", () => {
  const teams = projectRosters(
    pool("F", 5).map((p) => ({ ...p, positions: ["C"] })),
  );
  assert.deepEqual(
    teams[0]?.forwards[1]?.players.map((p) => p.id),
    ["F0", "F1", "F2", "F3"],
  );
  assert.equal(
    teams[0]?.forwards.flatMap((c) => c.players).filter((p) => p.adjusted)
      .length,
    1,
  );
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
  assert.equal(team?.forwards[0]?.players[0]?.id, "F0");
  assert.equal(rosterCountry(" ca "), "Canada");
  assert.equal(rosterCountry("SUI"), rosterCountry("CHE"));
  assert.equal(rosterCountry(null), null);
});
