import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import {
  fitAverageNhlTalent,
  predictAverageNhlTalent,
} from "../../../../src/lib/utils/domain/nhl-average-talent";
import {
  fitConditionalNhlTalent,
  predictConditionalNhlTalent,
} from "../../../../src/lib/utils/domain/nhl-conditional-talent";
import { NHL_GOALS_PER_WIN } from "../../../../src/lib/utils/domain/nhl-war";
import type { NhlTalentForecastDataset } from "../../../../src/lib/types/nhl-contract-talent-forecast";

const { values } = parseArgs({
  options: { input: { type: "string" }, help: { type: "boolean" } },
});
if (values.help) {
  console.log(
    "Offline positional WAR replay. --input COMPLETE_2009_2026_COHORT_JSON. Outputs aggregate metrics only. No writes or network.",
  );
  process.exit(0);
}
if (!values.input) throw Error("Missing cohort");
const sha = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
const bytes = readFileSync(values.input);
if (
  sha(bytes) !==
  "4de1582781f98f235ada75ca1a30cb2250df4300233bed0df8cd3fa01dba3f4d"
)
  throw Error("Expected the production training cohort");
const { seasons } = JSON.parse(bytes.toString()) as NhlTalentForecastDataset;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const errors = new Map<string, { year: number; id: number; error: number }[]>();
function record(test: string, year: number, id: number, error: number) {
  if (!Number.isFinite(error)) throw Error(test);
  const rows = errors.get(test) ?? [];
  rows.push({ year, id, error });
  errors.set(test, rows);
}
const years = [2022, 2023, 2024, 2025, 2026];
for (const year of years) {
  const train = { seasons: seasons.filter((s) => s.year < year) };
  const digest = sha(JSON.stringify(train));
  const { artifact } = fitAverageNhlTalent(train, year - 1, digest);
  const raw = fitConditionalNhlTalent(train, year - 1, digest).artifact;
  const target = seasons.find((s) => s.year === year)!;
  if (!target.seasonComplete || !target.officialCohortComplete)
    throw Error("Incomplete target");
  for (const position of ["D", "G"] as const) {
    const predictions = artifact.profiles
      .filter((p) => p.position === position)
      .map((p) => ({
        id: p.nhlPlayerId,
        last: p.latestAppearanceYear,
        rate: predictAverageNhlTalent(artifact, p.nhlPlayerId, year)
          .rateAboveAveragePer60,
      }))
      .filter((r): r is typeof r & { rate: number } => r.rate !== null)
      .sort((a, b) => b.rate - a.rate || a.id - b.id);
    const actual = target.players
      .filter(
        (p) =>
          p.position === position &&
          p.goalsAboveReplacement !== null &&
          p.minutes > 0,
      )
      .sort((a, b) => b.minutes - a.minutes || a.nhlPlayerId - b.nhlPlayerId);
    const mean =
      (60 * sum(actual.map((p) => p.goalsAboveReplacement!))) /
      sum(actual.map((p) => p.minutes));
    for (const window of [1, 2]) {
      const pool = predictions.filter((r) => year - r.last <= window);
      const rank = (n: number) => pool[n - 1]!.rate;
      for (const r of pool) {
        const player = actual.find((p) => p.nhlPlayerId === r.id);
        if (!player) continue;
        const exposure = player.minutes / 60 / NHL_GOALS_PER_WIN;
        const observed = (player.goalsAboveReplacement! * 60) / player.minutes;
        if (position === "D") {
          for (const n of [175, 192, 200]) {
            record(
              "D" + window + "-" + n,
              year,
              r.id,
              (r.rate - rank(n) - observed) * exposure,
            );
          }
        } else {
          const prior = predictConditionalNhlTalent(raw, r.id, year).ratePer60;
          if (prior === null) throw Error("Missing raw prediction");
          for (const shrink of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
            const keep = 1 - shrink;
            // Shrink both the goalie and the 55th-ranked replacement toward the same mean.
            record(
              "G" + window + "-" + shrink,
              year,
              r.id,
              (keep * (r.rate - rank(55)) - observed) * exposure,
            );
            // Keep the reference fixed to isolate the effect on individual talent.
            record(
              "fixed" + window + "-" + shrink,
              year,
              r.id,
              (keep * r.rate - rank(55) - observed) * exposure,
            );
            record(
              "centered" + window + "-" + shrink,
              year,
              r.id,
              (keep * r.rate - (observed - mean)) * exposure,
            );
            const ref = raw.references.find((a) => a.position === "G")!;
            record(
              "prior" + window + "-" + shrink,
              year,
              r.id,
              (keep * prior + shrink * ref.priorMean - observed) * exposure,
            );
          }
        }
      }
      // Independent proxy for the value of a seventh defenseman. Outcome minutes
      // define this evaluation cohort only, never a feature or a ranking input.
      if (position === "D") {
        const depth = actual.slice(192, 224);
        const depthRate =
          (60 * sum(depth.map((p) => p.goalsAboveReplacement!))) /
            sum(depth.map((p) => p.minutes)) -
          mean;
        for (const n of [175, 192, 200])
          record("depth" + window + "-" + n, year, year, rank(n) - depthRate);
      }
    }
  }
}
const metrics = (a: number[]) => ({
  rmse: Math.sqrt(sum(a.map((e) => e * e)) / a.length),
  mae: sum(a.map(Math.abs)) / a.length,
  bias: sum(a) / a.length,
});
for (const [test, rows] of errors) {
  const byYear = years.map(
    (y) => metrics(rows.filter((r) => r.year === y).map((r) => r.error)).rmse,
  );
  console.log(
    JSON.stringify({
      test,
      n: rows.length,
      players: new Set(rows.map((r) => r.id)).size,
      ...metrics(rows.map((r) => r.error)),
      byYear,
      firstThree: metrics(
        rows.filter((r) => r.year <= 2024).map((r) => r.error),
      ).rmse,
      lastTwo: metrics(rows.filter((r) => r.year > 2024).map((r) => r.error))
        .rmse,
    }),
  );
}
