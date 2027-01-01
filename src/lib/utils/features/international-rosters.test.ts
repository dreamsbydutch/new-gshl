import assert from "node:assert/strict";
import test from "node:test";
import {
  internationalProjections,
  projectRosters,
  projectedCountry,
  rosterCountry,
  toggleRosterLevel,
  type Candidate,
} from "./international-rosters";

/** Rating points in one step of these fixtures. */
const RATING_UNIT = 6;

void test("overview levels can be selected individually, combined and cleared", () => {
  const c = toggleRosterLevel([], "C");
  assert.deepEqual(c, ["C"]);
  const both = toggleRosterLevel(c, "D");
  assert.deepEqual(both, ["C", "D"]);
  assert.deepEqual(toggleRosterLevel(both, "C"), ["D"]);
  assert.deepEqual(toggleRosterLevel(c, "C"), []);
  assert.deepEqual(toggleRosterLevel(["B", "C", "D"], "A"), []);
});

void test("C and D use the next positional groups and stay out of lineups and player assignments", () => {
  const nations = ["Canada", "USA", "Sweden", "Finland", "Russia"];
  const all = [...nations, "Germany", "Czechia"];
  const pools = new Map(
    all.map(
      (country) =>
        [
          country,
          [...pool("F", 53), ...pool("D", 29), ...pool("G", 13)].map((p) => ({
            ...p,
            id: country + p.id,
          })),
        ] as const,
    ),
  );
  const { teams, players, overview } = internationalProjections(pools);
  for (const tier of ["C", "D"]) {
    const rows = overview.filter((row) => row.name === tier);
    assert.deepEqual(
      rows.map((row) => row.country),
      nations,
    );
    for (const row of rows) {
      assert.equal(row.count, 23);
      assert.equal(row.hasLineup, false);
      const i = tier === "C" ? 2 : 3;
      assert.equal(row.forward, 100 - 13 * i - 6);
      assert.equal(row.defence, 100 - 7 * i - 3);
      assert.equal(row.goalie, 100 - 3 * i - 1);
    }
  }
  for (const rosters of teams.values())
    assert.deepEqual(
      rosters.map((r) => r.name),
      ["A", "B"],
    );
  assert.ok(
    players.every((p) => !p.national || ["A", "B"].includes(p.national)),
  );
});

void test("the 10-player threshold applies independently to each depth team", () => {
  for (const [count, expected] of [
    [35, []],
    [36, [10]],
    [48, [13]],
    [49, [13, 10]],
  ] as const) {
    const { overview } = internationalProjections(
      new Map([["Finland", pool("F", count)]]),
    );
    assert.deepEqual(
      overview.filter((r) => !r.hasLineup).map((r) => r.count),
      expected,
    );
  }
});

function nationalPool(country: string) {
  return [...pool("F", 27), ...pool("D", 15), ...pool("G", 7)].map((p) => ({
    ...p,
    country,
    id: country + p.id,
  }));
}

void test("North America excludes both complete A rosters and keeps national assignments", () => {
  const pools = new Map(
    ["USA", "Canada"].map((c) => [c, nationalPool(c)] as const),
  );
  const { teams, players } = internationalProjections(pools);
  assert.equal(teams.get("North America")?.length, 2);
  const selected = players.filter((p) => p.combined?.team === "North America");
  assert.equal(selected.length, 46);
  assert.ok(selected.every((p) => p.national !== "A"));
  assert.ok(selected.some((p) => p.national === "B"));
  assert.equal(players.filter((p) => p.national === "A").length, 46);
  assert.equal(teams.get("Europe"), undefined);
  const promoted = selected[0]!;
  pools
    .get(promoted.country)!
    .find((p) => p.id === promoted.player.id)!.rating = 500;
  const updated = internationalProjections(pools).players.find(
    (p) => p.player.id === promoted.player.id,
  );
  assert.equal(updated?.national, "A");
  assert.equal(updated?.combined, undefined);
});

void test("Europe includes eligible national A players but excludes the four named countries and non-Europeans", () => {
  const countries = [
    "Sweden",
    "Finland",
    "Czechia",
    "Russia",
    "Japan",
    "Australia",
    "Germany",
    "Switzerland",
    "Slovakia",
    "Latvia",
  ];
  const { players, teams } = internationalProjections(
    new Map(countries.map((c) => [c, nationalPool(c).slice(0, 1)])),
  );
  assert.deepEqual(
    teams.get("Europe")?.map((r) => r.count),
    [4, 0],
  );
  assert.deepEqual(
    players
      .filter((p) => p.combined?.team === "Europe")
      .map((p) => p.country)
      .sort(),
    ["Germany", "Latvia", "Slovakia", "Switzerland"],
  );
  assert.ok(players.every((p) => p.national === "A"));
});

void test("combined A and B lineups match the player table and overview", () => {
  const pools = new Map(
    ["Germany", "Slovakia", "Canada", "USA"].map(
      (c) => [c, nationalPool(c)] as const,
    ),
  );
  const { teams, players, overview } = internationalProjections(pools);
  for (const team of ["Europe", "North America"]) {
    const lineups = teams.get(team)!;
    assert.deepEqual(
      lineups.map((r) => r.name),
      ["A", "B"],
    );
    assert.equal(
      new Set(lineups.flatMap((r) => r.members.map((p) => p.id))).size,
      46,
    );
    for (const roster of lineups) {
      const selected = players.filter(
        (p) => p.combined?.team === team && p.combined.tier === roster.name,
      );
      assert.equal(selected.length, 23);
      assert.deepEqual(
        new Set(selected.map((p) => p.player.id)),
        new Set(roster.members.map((p) => p.id)),
      );
      assert.equal(
        overview.find((r) => r.country === team && r.name === roster.name)
          ?.total,
        roster.totals.total,
      );
    }
  }
});

void test("team ratings average all 23 spots, with no experience bonus", () => {
  const candidates = nationalPool("Canada").map((p, i) => ({
    ...p,
    rating: RATING_UNIT,
    nhlPlayerId: i === 0 ? 8478402 : undefined,
  }));
  const { overview } = internationalProjections(
    new Map([["Canada", candidates]]),
  );
  const a = overview.find((row) => row.name === "A")!;
  for (const [key, expected] of [
    ["forward", 1],
    ["defence", 1],
    ["goalie", 1],
    ["total", 1],
  ] as const)
    assert.ok(Math.abs(a[key] / RATING_UNIT - expected) < 1e-9);
  assert.equal(a.veterans, 1);
  // Open spots count as zero.
  const short = internationalProjections(
    new Map([["Canada", candidates.slice(0, 1)]]),
  ).overview[0]!;
  assert.equal(short.total, RATING_UNIT / 23);
});

void test("even a tiny talent lead beats veteran status at every positional cutoff", () => {
  for (const [position, size] of [
    ["F", 13],
    ["D", 7],
    ["G", 3],
  ] as const) {
    const candidates = pool(position, size + 1);
    const lastIn = candidates[size - 1]!;
    const veteran = candidates[size]!;
    lastIn.rating = 1.001 * RATING_UNIT;
    veteran.rating = RATING_UNIT;
    veteran.nhlPlayerId = 8478402;
    veteran.playerName = "Alphabetically first";
    const [a, b] = projectRosters(candidates.reverse());
    assert.ok(a!.members.includes(lastIn));
    assert.ok(b!.members.includes(veteran));
    assert.equal(a!.totals.veterans, 0);
    assert.equal(b!.totals.veterans, 1);
  }
});

void test("audited hockey nationality takes priority and missing records use national appearances", () => {
  assert.deepEqual(projectedCountry(8477939, "SWE"), {
    country: "Sweden",
    estimatedCountry: false,
  });
  assert.equal(projectedCountry(8481581).country, "Canada");
  assert.equal(projectedCountry(8483445).country, "USA");
  assert.equal(projectedCountry(8477444).country, "Sweden");
  assert.equal(projectedCountry(8464977, "LTU").country, "Lithuania");
  assert.equal(projectedCountry(8482745, null).country, "Canada");
  assert.deepEqual(projectedCountry(0, "CAN", true), {
    country: "Canada",
    estimatedCountry: true,
  });
  assert.equal(projectedCountry(0, null).country, null);
  assert.equal(projectedCountry(0, "CAN").estimatedCountry, false);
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
void test("two distinct 23-player teams with ranked lines, pairs, extras and goalies", () => {
  const players = Object.freeze(
    [...pool("F", 26), ...pool("D", 14), ...pool("G", 8)].reverse(),
  );
  const teams = projectRosters(players);
  const ids = new Set<string>();
  teams.forEach((team, i) => {
    assert.equal(team.count, 23);
    assert.deepEqual(
      team.forwards.map((c) => c.players[0]?.id),
      i === 0 ? ["F0", "F1", "F2"] : ["F15", "F13", "F14"],
    );
    assert.deepEqual(
      team.defence.map((c) => c.players[0]?.id),
      i === 0 ? ["D0", "D1"] : ["D8", "D7"],
    );
    assert.equal(team.goalies[0]?.id, "G" + i * 3);
    assert.equal(team.extraForward?.id, i === 0 ? "F12" : "F25");
    assert.equal(team.extraDefender?.id, i === 0 ? "D6" : "D13");
    assert.equal(team.extraForward?.slot, i === 0 ? "LW" : "C");
    assert.equal(team.extraDefender?.slot, i === 0 ? "LD" : "RD");
    ids.add(team.extraForward.id);
    ids.add(team.extraDefender.id);
    for (const col of [...team.forwards, ...team.defence])
      for (const p of col.players) {
        assert.equal(p.adjusted, false);
        ids.add(p.id);
      }
    for (const g of team.goalies) ids.add(g.id);
  });
  assert.equal(ids.size, 46);
});
void test("extras respect wing and defence eligibility and leave four lines and three pairs intact", () => {
  const forwards = pool("F", 13);
  forwards[12]!.positions = ["C", "RW"];
  const defence = pool("D", 7);
  defence[6]!.positions = ["RD"];
  const [team] = projectRosters([...forwards, ...defence]);
  assert.equal(team?.extraForward?.slot, "RW");
  assert.equal(team?.extraDefender?.slot, "RD");
  assert.deepEqual(
    team?.forwards.map((c) => c.players.length),
    [4, 4, 4],
  );
  assert.deepEqual(
    team?.defence.map((c) => c.players.length),
    [3, 3],
  );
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
  assert.equal(team?.forwards[0]?.players[0]?.id, "F0");
  assert.deepEqual(
    team?.forwards[1]?.players.map((p) => p.id),
    ["F1", "F4", "F7", "F10"],
  );
  assert.equal(rosterCountry(" ca "), "Canada");
  assert.equal(rosterCountry("SUI"), rosterCountry("CHE"));
  assert.equal(rosterCountry(null), null);
});
void test("Marner stays at RW even when the only centre eligibility is his", () => {
  const forwards = pool("F", 12).map((p) => ({ ...p, positions: ["RW"] }));
  const marner = {
    ...forwards[11]!,
    nhlPlayerId: 8478483,
    positions: ["C", "RW"],
  };
  const [a] = projectRosters([...forwards.slice(0, 11), marner]);
  assert.equal(
    a?.forwards[2]?.players.some((p) => p.nhlPlayerId === 8478483),
    true,
  );
  assert.equal(a?.forwards[1]?.players.length, 4);
  assert.ok(a?.forwards[1]?.players.every((p) => p.adjusted));
});
void test("dual eligible wings cover shortfalls before single-position wings", () => {
  const f = pool("F", 12);
  f[1]!.positions = ["RW"];
  f[2]!.positions = ["C", "RW"];
  const [team] = projectRosters(f);
  assert.deepEqual(
    team?.forwards[1]?.players.map((p) => p.id),
    ["F2", "F4", "F7", "F10"],
  );
});
void test("a lower-ranked centre cannot displace a top-13 winger on a national or combined roster", () => {
  const players = pool("F", 27).map((p, i) => ({
    ...p,
    positions: [i < 3 || i === 13 || i === 26 ? "C" : i % 2 ? "LW" : "RW"],
  }));
  const { teams: projections } = internationalProjections(
    new Map([["Germany", players]]),
  );
  for (const teams of [
    projections.get("Germany")!,
    projections.get("Europe")!,
  ]) {
    teams.forEach((team, i) => {
      assert.deepEqual(team.members, players.slice(i * 13, (i + 1) * 13));
    });
    const centres = teams[0]!.forwards[1]!.players;
    assert.deepEqual(
      centres.slice(0, 3).map((p) => p.id),
      ["F0", "F1", "F2"],
    );
    assert.equal(centres[3]?.adjusted, true);
  }
});
void test("roster A keeps its top forwards even when B lacks centres", () => {
  const players = pool("F", 25).map((p, i) => ({
    ...p,
    positions: [i < 8 ? "C" : i % 2 ? "LW" : "RW"],
  }));
  const teams = projectRosters(players);
  assert.deepEqual(teams[0]?.members, players.slice(0, 13));
  assert.deepEqual(teams[1]?.members, players.slice(13));
  assert.deepEqual(
    teams[0]?.forwards[1]?.players.map((p) => p.id),
    ["F0", "F3", "F6", "F7"],
  );
  assert.equal(teams[0]?.extraForward?.id, "F12");
  assert.equal(teams[1]?.extraForward, undefined);
  assert.equal(teams[1]?.count, 12);
  const scarce = projectRosters(players.slice(5, 17))[0]!;
  assert.equal(scarce.forwards[1]?.players.filter((p) => p.adjusted).length, 1);
  assert.equal(scarce.forwards[1]?.players.at(-1)?.id, "F16");
});

void test("three leading centres stay in the top six when another centre can step in", () => {
  const players = pool("F", 13);
  for (const i of [0, 1, 3, 7, 10]) players[i]!.positions = ["C"];
  players[3]!.hand = "L";
  players[4]!.positions = ["LW"];
  const [team] = projectRosters(players);
  const topSix = team!.forwards.flatMap((c) =>
    c.players.slice(0, 2).map((p) => p.id),
  );
  for (const id of ["F0", "F1", "F3"]) assert.ok(topSix.includes(id));
  assert.deepEqual(
    team!.forwards[1]!.players.map((p) => p.id),
    ["F0", "F1", "F7", "F10"],
  );
});

void test("Europe's highest-rated centre anchors line one despite wing eligibility", () => {
  const talent = [
    3.75, 2.36, 2.34, 2.31, 1.71, 1.61, 1.55, 1.42, 1.35, 1.32, 1.29, 1.12,
    1.02,
  ];
  const slots = [
    "C/LW/RW",
    "C",
    "C/LW",
    "LW",
    "LW",
    "C/LW",
    "LW/RW",
    "LW/RW",
    "LW/RW",
    "LW/RW",
    "RW",
    "C/LW",
    "C/LW",
  ];
  const forwards = pool("F", 13).map((p, i) => ({
    ...p,
    hand: "L",
    rating: talent[i]! * RATING_UNIT,
    positions: slots[i]!.split("/"),
  }));
  const [team] = projectRosters(forwards);
  assert.deepEqual(
    team!.forwards[1]!.players.slice(0, 2).map((p) => p.id),
    ["F0", "F1"],
  );
  assert.ok(
    team!.forwards.some((c) =>
      c.players.slice(0, 2).some((p) => p.id === "F2"),
    ),
  );
});

void test("the 13th forward can cover 4C to free a star for the top six", () => {
  const players = pool("F", 13);
  for (const i of [0, 1, 3, 7, 12]) players[i]!.positions = ["C"];
  players[4]!.positions = ["LW"];
  players[10]!.positions = ["RW"];
  const team = projectRosters(players)[0]!;
  assert.equal(team.extraForward?.id, "F11");
  assert.equal(team.forwards[1]!.players[3]!.id, "F12");
  const topSix = team.forwards.flatMap((c) =>
    c.players.slice(0, 2).map((p) => p.id),
  );
  for (const id of ["F0", "F1", "F3"]) assert.ok(topSix.includes(id));
});
