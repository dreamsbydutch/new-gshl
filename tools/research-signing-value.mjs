// Reads one cached snapshot only; no network access or data writes.
// Run with tsx: npx tsx tools/research-signing-value.mjs [source.json]
import fs from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  expectedSigningRating,
  openingSigningSalary,
} from "../src/lib/utils/features/signing-value.ts";
import { gshlPerformanceRating } from "../src/lib/utils/domain/gshl-performance-rating.ts";

const source = fs.readFileSync(
  process.argv[2] ?? ".local-data/signing-value-20261230/source-position.json",
);
const d = JSON.parse(source);
const day = (value) =>
  value == null ? null : new Date(value).toISOString().slice(0, 10);
const contracts = d.contracts.map((row) => ({
  ...row,
  start: day(row.start),
  end: day(row.end),
  signed: day(row.signed),
  salary: row.salary == null ? null : Number(row.salary),
}));
const teams = new Map(d.teams.map((t) => [t.id, t]));
const owners = new Map(d.franchises.map((f) => [f.id, f.ownerId]));
const totals = new Map(d.totals.map((t) => [`${t.seasonId}:${t.playerId}`, t]));
const rows = [];
const coverage = [];
for (const season of d.seasons
  .filter((s) => !s.nhlOnly && day(s.endDate) < day(d.fetchedAt))
  .sort((a, b) => a.year - b.year)) {
  const picks = d.picks.filter((p) => p.seasonId === season.id);
  if (!picks.length) continue;
  let noSalary = 0,
    noGrade = 0;
  for (const p of picks) {
    const salary = openingSigningSalary(
      contracts,
      p.playerId,
      owners.get(teams.get(p.teamId)?.franchiseId),
      day(season.startDate),
    );
    if (salary === null) {
      noSalary++;
      continue;
    }
    const total = totals.get(`${season.id}:${p.playerId}`);
    const rating =
      total &&
      gshlPerformanceRating(total, "playerTotalStatLines", season.year);
    if (rating == null) {
      noGrade++;
      continue;
    }
    rows.push({
      year: season.year,
      salary,
      rating,
      position: total.posGroup,
      playerId: p.playerId,
    });
  }
  coverage.push({ year: season.year, picks: picks.length, noSalary, noGrade });
}

const features = {
  constant: () => 0,
  linear: (m) => m,
  sqrt: Math.sqrt,
  log: Math.log,
};
function fit(sample, family) {
  const xs = sample.map((r) => features[family](r.salary / 1e6));
  const mx = xs.reduce((a, b) => a + b, 0) / sample.length;
  const my = sample.reduce((a, r) => a + r.rating, 0) / sample.length;
  const variance = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = variance
    ? Math.max(
        0,
        sample.reduce((a, r, i) => a + (xs[i] - mx) * (r.rating - my), 0) /
          variance,
      )
    : 0;
  return { intercept: my - slope * mx, slope };
}
const predict = (r, family, c) =>
  c.intercept + c.slope * features[family](r.salary / 1e6);
function errors(pairs) {
  return {
    n: pairs.length,
    rmse: Math.sqrt(
      pairs.reduce((a, [p, y]) => a + (p - y) ** 2, 0) / pairs.length,
    ),
    mae: pairs.reduce((a, [p, y]) => a + Math.abs(p - y), 0) / pairs.length,
  };
}
function heldOut(family, key) {
  return errors(
    [...new Set(rows.map((r) => r[key]))].flatMap((value) => {
      const c = fit(
        rows.filter((r) => r[key] !== value),
        family,
      );
      return rows
        .filter((r) => r[key] === value)
        .map((r) => [predict(r, family, c), r.rating]);
    }),
  );
}
const lastTwo = [...new Set(rows.map((r) => r.year))].sort().slice(-2);
const models = Object.keys(features).map((family) => {
  const c = fit(
    rows.filter((r) => !lastTwo.includes(r.year)),
    family,
  );
  return {
    family,
    coefficients: fit(rows, family),
    heldOutSeason: heldOut(family, "year"),
    heldOutPlayer: heldOut(family, "playerId"),
    latestTwoSeasons: errors(
      rows
        .filter((r) => lastTwo.includes(r.year))
        .map((r) => [predict(r, family, c), r.rating]),
    ),
  };
});
const residual = (sample) =>
  sample.reduce(
    (a, r) => a + r.rating - predict(r, "sqrt", models[2].coefficients),
    0,
  ) / sample.length;
console.log(
  JSON.stringify(
    {
      sourceSha256: createHash("sha256").update(source).digest("hex"),
      coverage,
      n: rows.length,
      uniquePlayers: new Set(rows.map((r) => r.playerId)).size,
      salaryRange: [
        Math.min(...rows.map((r) => r.salary)),
        Math.max(...rows.map((r) => r.salary)),
      ],
      models,
      sqrtResiduals: Object.fromEntries(
        ["F", "D", "G"].map((position) => {
          const group = rows.filter((r) => r.position === position);
          return [position, { n: group.length, mean: residual(group) }];
        }),
      ),
    },
    null,
    2,
  ),
);
// Verify after printing so a deliberate refit can still read its output.
for (const row of rows) {
  const expected = expectedSigningRating(row.salary);
  assert.ok(
    expected !== null &&
      Math.abs(expected - predict(row, "sqrt", models[2].coefficients)) < 1e-9,
    "Refit does not match the display curve; review changed sources before updating coefficients",
  );
}
