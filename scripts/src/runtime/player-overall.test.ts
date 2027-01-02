import assert from "node:assert/strict";
import test from "node:test";
import {
  keeperBoard,
  type KeeperLine,
  type KeeperSource,
} from "./keeper-talent";
import {
  overallBoard,
  overallSeasonWeights,
  presentGoalieValue,
  presentSkaterValue,
} from "./player-overall";

const year = 2027;
const skater = (
  GP: number,
  points: number,
  season = year,
  posGroup: "F" | "D" = "F",
) => ({
  playerId: "s",
  posGroup,
  year: season,
  GP,
  G: GP * points * 0.4,
  A: GP * points * 0.6,
  P: GP * points,
  PPP: GP * points * 0.25,
  SOG: GP * 2.5,
  HIT: GP,
  BLK: GP * 0.5,
});
const goalie = (GP: number, percentage: number) => ({
  playerId: "g",
  posGroup: "G" as const,
  year,
  GP,
  W: GP * 0.55,
  SA: GP * 28,
  SV: GP * 28 * percentage,
  TOI: GP * 59,
});

test("present value follows rates, not games already played", () => {
  const part = presentSkaterValue([skater(20, 1)], year);
  const more = presentSkaterValue([skater(40, 1)], year);
  const weaker = presentSkaterValue([skater(40, 0.6)], year);
  assert.ok(part < more, "a larger sample firms up the same rate");
  assert.ok(weaker < part);
  // Forward at a point a game with no earlier history.
  assert.ok(Math.abs(more - 0.4094) < 0.0005, String(more));
});

test("a hot week is tempered and this season outweighs last season", () => {
  const hot = presentSkaterValue([skater(3, 2)], year);
  assert.ok(hot < presentSkaterValue([skater(40, 1)], year));
  const rising = [skater(40, 1), skater(82, 0.5, 2026)];
  const falling = [skater(40, 0.5), skater(82, 1, 2026)];
  assert.ok(
    presentSkaterValue(rising, year) > presentSkaterValue(falling, year),
  );
  for (const weights of Object.values(overallSeasonWeights))
    assert.ok(weights.every((w, i) => !i || w < weights[i - 1]!));
});

test("goalies count more with more starts and better saves", () => {
  const value = (share: number, percentage = 0.915) =>
    presentGoalieValue([goalie(30, percentage)], year, share);
  assert.equal(value(0), 0);
  assert.ok(value(0.3) < value(0.65));
  assert.ok(value(0.65, 0.89) < value(0.65));
});

function source(): KeeperSource {
  const s: KeeperSource = {
    year,
    seasonId: "now",
    games: Object.fromEntries(
      Array.from({ length: 32 }, (_, i) => ["T" + i, 41]),
    ),
    players: [],
    lines: [],
  };
  const add = (
    id: string,
    posGroup: KeeperLine["posGroup"],
    line: (season: number) => Partial<KeeperLine> | null,
    extra = {},
  ) => {
    s.players.push({
      _id: id,
      isActive: true,
      posGroup,
      nhlPos: [
        posGroup === "F" ? ["C", "LW", "RW"][s.players.length % 3]! : posGroup,
      ],
      ...extra,
    });
    for (let season = 2014; season <= year; season++) {
      const row = line(season);
      if (row)
        s.lines.push({
          W: 0,
          SA: 0,
          SV: 0,
          GA: 0,
          TOI: 1000,
          age: 27,
          nhlTeam: ["T0"],
          ...skater(60, 0.5, season),
          ...row,
          _id: season + id,
          playerId: id,
          posGroup,
          year: season,
          seasonId: season === year ? "now" : String(season),
        } as KeeperLine);
    }
  };
  for (let i = 0; i < 210; i++)
    add("f" + i, "F", (season) =>
      skater(season === year ? 40 : 50, 0.25 + (i % 70) / 100),
    );
  for (let i = 0; i < 40; i++)
    add("d" + i, "D", (season) =>
      skater(season === year ? 40 : 50, 0.15 + i / 100, season, "D"),
    );
  for (let i = 0; i < 40; i++)
    add("g" + i, "G", (season) => {
      const GP = season === year ? 8 + (i % 24) : 15 + i;
      return {
        ...goalie(GP, 0.89 + i / 2000),
        W: Math.round(GP / 2),
        GA: GP * 2.6,
      };
    });
  const star = (season: number) => skater(season === year ? 40 : 54, 1.3);
  add("star", "F", star);
  add("out", "F", (season) => (season === year ? null : star(season)));
  add("young", "F", star, {});
  add("old", "F", star, {});
  for (const line of s.lines)
    if (line.playerId === "young") line.age = 20 - (year - line.year);
    else if (line.playerId === "old") line.age = 39 - (year - line.year);
  s.players.push({ _id: "unseen", isActive: true, posGroup: "F" });
  return s;
}

test("the board ranks everyone once and never reads age, prices or Contract Value", () => {
  const s = source();
  const board = overallBoard(s);
  assert.equal(board.size, s.players.length);
  assert.deepEqual(board.get("unseen"), {
    currentRating: null,
    currentRk: null,
  });
  const grade = (id: string) => board.get(id)!.currentRating!;
  assert.ok(
    [...board.values()].every(
      (r) =>
        r.currentRating === null ||
        (r.currentRating >= 0 && r.currentRating <= 100),
    ),
  );
  assert.ok(grade("young") >= grade("star") - 1);
  assert.ok(
    Math.abs(grade("young") - grade("old")) < 2,
    "only position differs",
  );
  // Missing the season so far lowers an established star without erasing him.
  assert.ok(grade("out") < grade("star") && grade("out") > 50);
  const before = JSON.stringify(keeperBoard(s));
  for (const p of s.players) {
    p.salary = 1;
    p.overallRating = 1;
    p.currentRating = 1;
  }
  for (const line of s.lines) line.seasonRating = 100;
  assert.deepEqual(overallBoard(s), board);
  assert.equal(JSON.stringify(keeperBoard(s)), before);
});

test("forward Overall uses the present-rate fringe and bench start share monotonically", () => {
  const s = source();
  const board = overallBoard(s);
  const forwards = s.players
    .filter((p) => p.posGroup === "F" && p._id.startsWith("f"))
    .map((p) => {
      const idx = Number(p._id.slice(1));
      return {
        id: p._id,
        pts: 0.25 + (idx % 70) / 100,
        pos: p.nhlPos![0]!,
        grade: board.get(p._id)!.currentRating!,
      };
    });
  // Within the same single position, higher scoring rate must stay strictly monotonic.
  for (const pos of ["C", "LW", "RW"]) {
    const samePos = forwards
      .filter((f) => f.pos === pos)
      .sort((a, b) => a.pts - b.pts);
    for (let i = 1; i < samePos.length; i++) {
      assert.ok(
        samePos[i]!.grade >= samePos[i - 1]!.grade,
        `${pos} monotonicity violated at ${samePos[i - 1]!.pts} -> ${samePos[i]!.pts}`,
      );
    }
  }
  // Replacement fringe (#127-#140 overall F) sits near 50 on the present-rate pool.
  const rankedF = [...board.entries()]
    .filter(
      ([id, v]) =>
        v.currentRating !== null &&
        s.players.find((p) => p._id === id)?.posGroup === "F",
    )
    .map(([, v]) => v.currentRating!)
    .sort((a, b) => b - a);
  const fringeAvg = rankedF.slice(126, 140).reduce((sum, g) => sum + g, 0) / 14;
  assert.ok(
    fringeAvg >= 48 && fringeAvg <= 53,
    `expected present-rate fringe near 50, got ${fringeAvg.toFixed(2)}`,
  );
});

test("defense Overall evaluates against the active-slot present-rate fringe (#50-#63)", () => {
  const s = source();
  for (let i = 40; i < 80; i++) {
    const id = "d" + i;
    s.players.push({ _id: id, isActive: true, posGroup: "D", nhlPos: ["D"] });
    for (let season = 2014; season <= year; season++) {
      s.lines.push({
        W: 0,
        SA: 0,
        SV: 0,
        GA: 0,
        TOI: 1000,
        age: 27,
        nhlTeam: ["T0"],
        ...skater(
          season === year ? 40 : 50,
          0.15 + (i % 60) / 100,
          season,
          "D",
        ),
        _id: season + id,
        playerId: id,
        posGroup: "D",
        year: season,
        seasonId: season === year ? "now" : String(season),
      } as KeeperLine);
    }
  }
  const board = overallBoard(s);
  const rankedD = [...board.entries()]
    .filter(
      ([id, v]) =>
        v.currentRating !== null &&
        s.players.find((p) => p._id === id)?.posGroup === "D",
    )
    .map(([, v]) => v.currentRating!)
    .sort((a, b) => b - a);
  const fringeAvg = rankedD.slice(49, 63).reduce((sum, g) => sum + g, 0) / 14;
  assert.ok(
    fringeAvg >= 48.5 && fringeAvg <= 51.5,
    `expected present-rate D fringe near 50, got ${fringeAvg.toFixed(2)}`,
  );
});
