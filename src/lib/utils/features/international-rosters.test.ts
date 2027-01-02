import assert from "node:assert/strict";
import test from "node:test";
import { OPEN_ROSTER_SPOT_RATING } from "../domain/hockey-ratings";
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
  // Open spots count as the non-NHL baseline (30).
  const short = internationalProjections(
    new Map([["Canada", candidates.slice(0, 1)]]),
  ).overview[0]!;
  assert.equal(
    short.total,
    (RATING_UNIT + 22 * OPEN_ROSTER_SPOT_RATING) / 23,
  );
  assert.equal(
    short.forward,
    (RATING_UNIT + 12 * OPEN_ROSTER_SPOT_RATING) / 13,
  );
  assert.equal(short.defence, OPEN_ROSTER_SPOT_RATING);
  assert.equal(short.goalie, OPEN_ROSTER_SPOT_RATING);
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

void test("roster requires four PK forwards dressed while overall rating still governs callups", () => {
  const players = pool("F", 18).map((p, i) => ({
    ...p,
    rating: 90 - i * 2,
    positions: i % 3 === 0 ? ["C"] : i % 3 === 1 ? ["LW"] : ["RW"],
    sides: {
      offense: 70,
      defense: 60,
      powerPlay: null,
      penaltyKill: null as number | null,
    },
  }));
  // Only two PK forwards in the top 13 (F0, F1).
  players[0]!.sides.penaltyKill = 75;
  players[1]!.sides.penaltyKill = 72;
  // Two strong overall PK forwards just outside the top 13 (F13, F14).
  players[13]!.sides.penaltyKill = 70;
  players[14]!.sides.penaltyKill = 74;
  // One low-overall player with elite PK (F17: rating 56, PK 99) must NOT beat F13/F14.
  players[17]!.sides.penaltyKill = 99;

  const [a, b] = projectRosters(players);
  assert.equal(a!.pkForwards, 4);
  const dressedA = a!.forwards.flatMap((c) => c.players.map((p) => p.id));
  assert.ok(dressedA.includes("F13"));
  assert.ok(dressedA.includes("F14"));
  assert.ok(!a!.members.some((p) => p.id === "F17"));
  // Displaced non-PK forwards (F11, F12) move cleanly to Roster B.
  assert.ok(b!.members.some((p) => p.id === "F11"));
  assert.ok(b!.members.some((p) => p.id === "F12"));
});

void test("bottom-six shutdown line follows the defensive centre and pairs best defensive wingers", () => {
  const players = pool("F", 13).map((p, i) => ({
    ...p,
    rating: 95 - i * 2,
    positions: i % 3 === 0 ? ["C"] : i % 3 === 1 ? ["LW"] : ["RW"],
    sides: {
      offense: 75,
      defense: 50,
      powerPlay: null as number | null,
      penaltyKill: null as number | null,
    },
  }));
  // 4 centres: F0 (1C), F3 (2C), F6 (3C - offensive), F9 (4C - shutdown PK).
  players[6]!.sides = { offense: 88, defense: 42, powerPlay: 82, penaltyKill: null };
  players[9]!.sides = { offense: 52, defense: 92, powerPlay: null, penaltyKill: 90 };
  // Bottom-six wingers: F7 (LW, offensive), F8 (RW, defensive PK), F10 (LW, defensive PK), F11 (RW, offensive).
  players[7]!.sides = { offense: 84, defense: 45, powerPlay: 75, penaltyKill: null };
  players[8]!.sides = { offense: 55, defense: 89, powerPlay: null, penaltyKill: 86 };
  players[10]!.sides = { offense: 54, defense: 91, powerPlay: null, penaltyKill: 88 };
  players[11]!.sides = { offense: 82, defense: 44, powerPlay: 74, penaltyKill: null };
  // Ensure 4 PK forwards exist in top 12.
  players[0]!.sides.penaltyKill = 70;

  const [a] = projectRosters(players);
  assert.equal(a!.shutdownLine, 3);
  assert.equal(a!.forwards[0]!.players[3]!.id, "F10");
  assert.equal(a!.forwards[1]!.players[3]!.id, "F9");
  assert.equal(a!.forwards[2]!.players[3]!.id, "F8");
  assert.equal(a!.forwards[0]!.players[2]!.id, "F7");
  assert.equal(a!.forwards[2]!.players[2]!.id, "F11");
});

void test("close-overall defensive/offensive wingers swap between Line 2 and shutdown line without burying stars", () => {
  const players = pool("F", 13).map((p, i) => ({
    ...p,
    rating: 95 - i * 3,
    positions: i % 3 === 0 ? ["C"] : i % 3 === 1 ? ["LW"] : ["RW"],
    sides: {
      offense: 70,
      defense: 60,
      powerPlay: null as number | null,
      penaltyKill: i < 4 ? 75 : null,
    },
  }));
  // Make Line 3 centre (F6) the shutdown centre.
  players[6]!.sides = { offense: 50, defense: 92, powerPlay: null, penaltyKill: 88 };
  players[9]!.sides = { offense: 75, defense: 50, powerPlay: null, penaltyKill: null };
  // F4 (Line 2 LW, rating 82) is defensive specialist; F7 (Line 3 LW, rating 80 — within 3 pts) is offensive sniper.
  players[4]!.rating = 82;
  players[4]!.sides = { offense: 52, defense: 94, powerPlay: null, penaltyKill: 85 };
  players[7]!.rating = 80;
  players[7]!.sides = { offense: 92, defense: 45, powerPlay: 88, penaltyKill: null };

  const [a] = projectRosters(players);
  assert.equal(a!.shutdownLine, 2);
  assert.equal(a!.forwards[0]!.players[1]!.id, "F7");
  assert.equal(a!.forwards[0]!.players[2]!.id, "F4");
});

void test("roster requires four PK defensemen dressed while overall rating governs callups", () => {
  const players = pool("D", 12).map((p, i) => ({
    ...p,
    rating: 90 - i * 2,
    positions: [i % 2 === 0 ? "LD" : "RD"],
    sides: {
      offense: 65,
      defense: 65,
      powerPlay: null,
      penaltyKill: null as number | null,
    },
  }));
  // Only two PK defensemen in the top 7 (D0, D1).
  players[0]!.sides.penaltyKill = 76;
  players[1]!.sides.penaltyKill = 74;
  // Two strong overall PK defensemen just outside the top 7 (D7, D8).
  players[7]!.sides.penaltyKill = 72;
  players[8]!.sides.penaltyKill = 75;
  // Low-overall elite PK specialist (D11: rating 68, PK 99) must not jump D7/D8.
  players[11]!.sides.penaltyKill = 99;

  const [a, b] = projectRosters(players);
  const dressedD = a!.defence.flatMap((c) => c.players.map((p) => p.id));
  assert.equal(dressedD.length, 6);
  assert.ok(dressedD.includes("D0"));
  assert.ok(dressedD.includes("D1"));
  assert.ok(dressedD.includes("D7"));
  assert.ok(dressedD.includes("D8"));
  assert.ok(!a!.members.some((p) => p.id === "D11"));
  // Displaced non-PK defensemen (D5, D6) move to Roster B.
  assert.ok(b!.members.some((p) => p.id === "D5"));
  assert.ok(b!.members.some((p) => p.id === "D6"));
});
