import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bundledTalent, parseNightlyTalent } from "./nhl-current-talent";
import {
  currentRecordedWar,
  recordedContractSeasons,
  recordedNhlWarGoals,
  recordedSeasonWarGoals,
  recordedWarRow,
} from "./nhl-recorded-war";
import { nhlWar, NHL_GOALS_PER_WIN } from "./nhl-war";

function rows(file: string) {
  return readFileSync("docs/product/war22/" + file + ".csv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(","));
}

void test("WAR 2.2 matches every archived season and the replay leaderboards", () => {
  const seasons = new Map<
    number,
    { id: number; position: string; war: number }[]
  >();
  const players = rows("seasons");
  assert.equal(players.length, 13325);
  for (const cells of players) {
    const year = Number(cells[0]),
      id = Number(cells[1]);
    // Read from the end to allow commas in player names.
    const position = cells.at(-15)!;
    const hours = Number(cells.at(-14)),
      original = Number(cells.at(-13)),
      full = Number(cells.at(-2));
    const goals = original * NHL_GOALS_PER_WIN;
    const war = nhlWar(
      recordedNhlWarGoals(year - 1, position, hours * 60, goals),
    )!;
    assert.ok(Math.abs(war - (0.2 * original + 0.8 * full)) < 2e-8, String(id));
    const group = seasons.get(year) ?? [];
    group.push({ id, position, war });
    seasons.set(year, group);
  }
  const checks = rows("blends/annual").filter((r) => r[1] === "blend80");
  assert.equal(checks.length, 18);
  for (const [year, , first, ten, fifty, peak] of checks) {
    const ranked = seasons
      .get(Number(year))!
      .sort((a, b) => b.war - a.war || a.id - b.id);
    const goalies = (n: number) =>
      ranked.slice(0, n).filter((r) => r.position === "G");
    assert.deepEqual(
      [1, 10, 50].map((n) => goalies(n).length),
      [first, ten, fifty].map(Number),
    );
    assert.ok(Math.abs(goalies(ranked.length)[0]!.war - Number(peak)) < 2e-8);
  }
});

void test("goalie quality puts full-time roles on one scale without changing skaters", () => {
  const sizes = { F: 12 * 32, D: 6 * 32, G: 32 };
  const seasons = new Map<
    string,
    { position: string; hours: number; war: number }[]
  >();
  for (const cells of rows("seasons")) {
    if (Number(cells[0]) < 2012) continue; // Warmup seasons.
    const position = cells.at(-15)!;
    const minutes = Number(cells.at(-14)) * 60;
    const row = Object.freeze({
      seasonStartYear: Number(cells[0]) - 1,
      position,
      minutes,
      qualification: "ranked",
      goalsAboveReplacement: Number(cells.at(-13)) * NHL_GOALS_PER_WIN,
    });
    const goals = recordedWarRow(row).goalsAboveReplacement;
    if (position !== "G")
      assert.equal(
        goals,
        recordedNhlWarGoals(
          row.seasonStartYear,
          position,
          minutes,
          row.goalsAboveReplacement,
        ),
      );
    const season = seasons.get(cells[0]!) ?? [];
    season.push({ position, hours: minutes / 60, war: nhlWar(goals)! });
    seasons.set(cells[0]!, season);
  }
  const spread = (position: keyof typeof sizes) => {
    const values = [...seasons.values()].flatMap((season) =>
      season
        .filter((r) => r.position === position)
        .sort((a, b) => b.hours - a.hours)
        .slice(0, sizes[position])
        .map((r) => r.war),
    );
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(
      values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length,
    );
  };
  for (const position of ["F", "D"] as const) {
    const ratio = spread("G") / spread(position);
    assert.ok(ratio > 0.9 && ratio < 1.1, `G/${position} ${ratio}`);
  }
});

void test("goalie quality rewards better play and discounts short samples", () => {
  const score = (minutes: number, gar: number) =>
    recordedSeasonWarGoals(2024, "G", minutes, gar)!;
  const average = (minutes: number) => score(minutes, (0.3933 * minutes) / 60);
  assert.ok(score(3000, 40) > score(3000, 30));
  assert.ok(average(3600) > average(1200) && average(1200) > 0);
  // Ten goals above average earn more credit over a full season than a cameo.
  const credit = (minutes: number) =>
    score(minutes, (0.3933 * minutes) / 60 + 10) - average(minutes);
  assert.ok(credit(3600) > 2 * credit(600));
  assert.equal(recordedSeasonWarGoals(2024, "G", 3000, null), null);
  assert.equal(recordedSeasonWarGoals(2024, "G", 0, 0), 0);
  assert.equal(recordedSeasonWarGoals(2007, "G", 3000, 10), 10);
  assert.equal(recordedSeasonWarGoals(2026, "G", 3000, 10), 10);
  assert.ok(recordedSeasonWarGoals(2026, "G", 3000, 10, 0.3)! < 10);
});

void test("current, unsupported, missing and unqualified observations keep their source values", () => {
  for (const year of [2007, 2008, 2009, 2010, 2026, 2027])
    assert.equal(recordedNhlWarGoals(year, "G", 3000, 10), 10);
  assert.equal(recordedNhlWarGoals(2016, "G", 3000, null), null);
  assert.equal(recordedNhlWarGoals(2016, "G", 0, 0), 0);
  const row = {
    seasonStartYear: 2016,
    position: "G",
    minutes: 3000,
    qualification: "provisional",
    goalsAboveReplacement: 10,
  };
  assert.equal(recordedWarRow(row), row);
});

void test("current player and contract WAR use one live baseline without altering projections", () => {
  const snapshot = bundledTalent;
  const before = JSON.stringify(snapshot.rows);
  const players = currentRecordedWar(snapshot);
  const updated = currentRecordedWar({
    ...snapshot,
    goalieSavingPer60: snapshot.goalieSavingPer60 + 0.1,
  });
  const factors = {
    F: 1.1044949488687674,
    D: 1.2666338651972735,
    G: 0.9651258695994736,
  };
  for (const [i, row] of players.entries()) {
    const raw = snapshot.rows[i]!.goalsAboveReplacement;
    const hours = row.position === "G" ? row.minutes / 60 : 0;
    const reliability = row.minutes / (row.minutes + 3857);
    const expected =
      row.position === "G"
        ? factors.G *
          ((raw - snapshot.goalieSavingPer60 * hours) * reliability +
            0.12072193516847736 * hours)
        : 0.2 * raw + 0.8 * factors[row.position] * raw;
    assert.ok(Math.abs(row.goalsAboveReplacement! - expected) < 1e-10);
    assert.equal(row.winsAboveReplacement, nhlWar(row.goalsAboveReplacement));
    assert.ok(
      Math.abs(
        updated[i]!.goalsAboveReplacement! -
          expected +
          0.1 * factors.G * hours * reliability,
      ) < 1e-10,
    );
  }
  const goalie = players.find((r) => r.position === "G")!;
  const contract = { playerId: "canonical", nhlPlayerId: goalie.nhlPlayerId };
  const [population] = recordedContractSeasons(
    [
      {
        seasonStartYear: 2026,
        currentSeasonStartYear: 2026,
        populationComplete: false,
        teamGames: null,
        observations: [],
      },
    ],
    [contract, contract],
    snapshot,
  );
  assert.deepEqual(population?.observations, [
    { ...goalie, playerId: "canonical" },
  ]);
  assert.equal(JSON.stringify(snapshot.rows), before);
  assert.equal(
    parseNightlyTalent({ ...snapshot, goalieSavingPer60: undefined }),
    undefined,
  );
});
