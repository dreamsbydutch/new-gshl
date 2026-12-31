import { type buildDraftDataset, errors, observation } from "./draft-replay";
import {
  fitCurve,
  predictCurve,
  type Observation,
} from "./draft-slot-research";
type Data = ReturnType<typeof buildDraftDataset>;

function quantile(values: number[], q: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(q * sorted.length)]!;
}
function outcomes(rows: Observation[]) {
  const curve = fitCurve(rows, "normalized-power");
  const elite = quantile(
    rows.map((p) => p.rating),
    0.9,
  );
  const bands = Array.from({ length: 10 }, (_, i) => {
    const group = rows.filter(
      (p) => Math.floor((10 * (p.pick - 1)) / p.maxPick) === i,
    );
    // Tiny fixture drafts may have empty deciles.
    const sample = group.length ? group : rows;
    const values = sample.map((p) => p.rating);
    return {
      n: group.length,
      p10: quantile(values, 0.1),
      p90: quantile(values, 0.9),
      eliteRate: values.filter((v) => v >= elite).length / values.length,
    };
  });
  return { curve, elite, bands };
}
export function validateDraftOutcomes(data: Data) {
  const seasons = data.seasons.map((s) => ({
    ...s,
    rows: s.selections.map((p) => observation(s, p)),
  }));
  function benchmark(year: number, start: number) {
    const prior = seasons.filter((s) => s.year < year && s.end < start);
    const rows = prior.flatMap((s) => s.rows);
    if (!rows.length) return [];
    const recent = prior.filter((s) => s.era === "contract");
    return [
      {
        year,
        curve: fitCurve(rows, "normalized-power"),
        // Estimate signed outcome variance from completed drafts only.
        variance: Array.from({ length: 10 }, (_, i) => {
          const band = rows.filter(
            (p) => Math.floor((10 * (p.pick - 1)) / p.maxPick) === i,
          );
          const sample = band.length >= 2 ? band : rows;
          const mean = sample.reduce((n, p) => n + p.rating, 0) / sample.length;
          return Math.max(
            1,
            Math.round(
              sample.reduce((n, p) => n + (p.rating - mean) ** 2, 0) /
                Math.max(1, sample.length - 1),
            ),
          );
        }),
        contract:
          year >= 2022 && recent.length >= 2
            ? fitCurve(
                recent.flatMap((s) => s.rows),
                "normalized-power",
              )
            : null,
      },
    ];
  }
  const through = Math.max(...seasons.map((s) => s.year));
  const folds = seasons.flatMap((s) => {
    const train = seasons
      .filter((t) => t.year < s.year && t.end < s.start)
      .flatMap((t) => t.rows);
    if (!train.length) return [];
    const { curve, bands } = outcomes(train);
    const linear = fitCurve(train, "normalized-power", 1);
    const rows = s.rows.map((p) => {
      const band = bands[Math.floor((10 * (p.pick - 1)) / p.maxPick)]!;
      return {
        actual: p.rating,
        predicted: predictCurve(p, curve),
        baseline: predictCurve(p, linear),
        covered: p.rating >= band.p10 && p.rating <= band.p90,
      };
    });
    return [{ year: s.year, era: s.era, training: train.length, curve, rows }];
  });
  function metrics(rows: (typeof folds)[number]["rows"]) {
    return {
      power: errors(rows),
      linear: errors(
        rows.map((p) => ({ actual: p.actual, predicted: p.baseline })),
      ),
      coverage: rows.length
        ? rows.filter((p) => p.covered).length / rows.length
        : null,
    };
  }
  const grades = seasons
    .filter((s) => s.era === "contract")
    .flatMap((s) =>
      s.selections.flatMap((p) =>
        p.priorOverall != null && p.priorOverall > 0 && p.priorOverall <= 100
          ? [p.priorOverall]
          : [],
      ),
    );
  const rows = seasons.flatMap((s) => s.rows);
  return {
    overall: metrics(folds.flatMap((f) => f.rows)),
    contract: metrics(
      folds.filter((f) => f.era === "contract").flatMap((f) => f.rows),
    ),
    folds: folds.map(({ rows, ...meta }) => ({ ...meta, ...metrics(rows) })),
    fit: {
      version: 1,
      through,
      benchmarks: [
        ...seasons.flatMap((s) => benchmark(s.year, s.start)),
        ...benchmark(through + 1, Infinity),
      ],
      impactVersion: data.impactVersion,
      graded: grades.length,
      eliteGrade: grades.length ? quantile(grades, 0.99) : null,
      ...outcomes(rows),
    },
  };
}
