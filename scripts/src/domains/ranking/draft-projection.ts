import {
  draftMean,
  percentile,
  rankBalance,
} from "../../../../src/lib/utils/domain/draft-merit";
import {
  draftPosition,
  projectDraftPlayer,
} from "../../../../src/lib/utils/domain/draft-projection";
import {
  type buildDraftDataset,
  type validateDraftDataset,
  correlation,
  errors,
} from "./draft-replay";

type Data = ReturnType<typeof buildDraftDataset>;
type Season = Data["seasons"][number];
function samples(season: Season) {
  const last = Math.max(...season.selections.map((p) => p.round));
  return season.selections.flatMap((p) => {
    const position = draftPosition(p.priorPosition);
    const grade = p.priorOverall;
    if (!position || grade === null || grade <= 0 || grade > 100) return [];
    return [
      {
        pickId: p.pickId,
        grade,
        position,
        impact: p.total,
        starts: p.starts ?? 0,
        late: p.round === last,
      } as const,
    ];
  });
}
type Sample = ReturnType<typeof samples>[number];
const round = (n: number) => Math.round(n * 100) / 100;
function fitPlayers(rows: Sample[]) {
  const outcomes = rows.map((p) => p.impact);
  const late = rows.filter((p) => p.late);
  const baseline = draftMean(late.map((p) => p.impact)) ?? 0;
  function curve(group: Sample[]) {
    const depth = group.filter((p) => p.late);
    // Stabilize small final-round groups with one typical round of league observations.
    const replacement = round(
      (depth.reduce((n, p) => n + p.impact, 0) + 16 * baseline) /
        (depth.length + 16),
    );
    let impact = -Infinity,
      starts = 0;
    const knots = Array.from({ length: 13 }, (_, i) => {
      const grade = 30 + i * 5;
      let weight = 0,
        total = 0,
        workload = 0;
      for (const p of group) {
        const w = Math.max(0, 1 - Math.abs(grade - p.grade) / 10);
        weight += w;
        total += w * p.impact;
        workload += w * p.starts;
      }
      // Enforce non-decreasing forecasts despite noise near the ends.
      if (weight > 0) {
        impact = Math.max(impact, total / weight);
        starts = Math.max(starts, workload / weight);
      }
      const estimate = Number.isFinite(impact) ? round(impact) : 0;
      return {
        grade,
        impact: estimate,
        starts: round(starts),
        ovr: round(percentile(outcomes, estimate)),
        support: round(weight),
      };
    });
    return { replacement, knots };
  }
  const byPosition = (position: Sample["position"]) =>
    curve(rows.filter((p) => p.position === position));
  return {
    F: byPosition("F"),
    D: byPosition("D"),
    G: byPosition("G"),
    pooled: curve(rows),
  };
}

function combine(model: ReturnType<typeof fitPlayers>) {
  function combinePosition(position: Sample["position"]) {
    const { replacement, knots } = model[position];
    return {
      replacement,
      knots: knots.map((k, i) => ({
        ...k,
        ...(position === "G"
          ? { pooledSupport: model.pooled.knots[i]!.support }
          : {}),
        impact: model.pooled.knots[i]!.impact,
        ovr: model.pooled.knots[i]!.ovr,
      })),
    };
  }
  return {
    F: combinePosition("F"),
    D: combinePosition("D"),
    G: combinePosition("G"),
  };
}
export function validateDraftPlayers(
  data: Data,
  report: ReturnType<typeof validateDraftDataset>,
) {
  const slots = new Map(
    report.folds.flatMap((f) =>
      f.predictions.map((p) => [p.pickId, p.predicted] as const),
    ),
  );

  const seasons = data.seasons.map((s) => ({ ...s, rows: samples(s) }));
  const fallback: {
    impact: number;
    starts: number;
    projectedImpact: number;
    projectedStarts: number;
    slot: number;
  }[] = [];
  const folds = seasons.flatMap((s) => {
    const history = seasons
      .filter((t) => t.year < s.year && t.end < s.start)
      .flatMap((t) => t.rows);
    if (!history.length) return [];
    const model = fitPlayers(history);
    const combined = combine(model);
    const pooled = { ...model, F: model.pooled };
    const paired = s.rows.flatMap((p) => {
      const prediction = projectDraftPlayer(p.grade, p.position, combined);
      const byPosition = projectDraftPlayer(p.grade, p.position, model);
      const slot = slots.get(p.pickId);
      const base = projectDraftPlayer(p.grade, "F", pooled);
      if (prediction && p.position === "G" && !byPosition && slot != null)
        fallback.push({
          impact: p.impact,
          starts: p.starts,
          projectedImpact: prediction.projectedImpact,
          projectedStarts: prediction.projectedStarts,
          slot,
        });
      return prediction && base && byPosition && slot != null
        ? [{ ...p, ...prediction, base, byPosition, slot }]
        : [];
    });
    return [
      {
        year: s.year,
        era: s.era,
        training: history.length,
        eligible: s.selections.length,
        graded: s.rows.length,
        paired,
      },
    ];
  });
  type Pair = (typeof folds)[number]["paired"][number];
  function metrics(rows: Pair[]) {
    const measure = (key: "impact" | "starts", forecast: (p: Pair) => number) =>
      errors(rows.map((p) => ({ actual: p[key], predicted: forecast(p) })));
    return {
      impact: measure("impact", (p) => p.projectedImpact),
      positionImpact: measure("impact", (p) => p.byPosition.projectedImpact),
      slotImpact: measure("impact", (p) => p.slot),
      starts: measure("starts", (p) => p.projectedStarts),
      pooledStarts: measure("starts", (p) => p.base.projectedStarts),
    };
  }
  const all = folds.flatMap((f) => f.paired);
  const validation = {
    eligible: folds.reduce((n, f) => n + f.eligible, 0),
    overall: metrics(all),
    goalieFallback: {
      impact: errors(
        fallback.map((p) => ({
          actual: p.impact,
          predicted: p.projectedImpact,
        })),
      ),
      slotImpact: errors(
        fallback.map((p) => ({ actual: p.impact, predicted: p.slot })),
      ),
      starts: errors(
        fallback.map((p) => ({
          actual: p.starts,
          predicted: p.projectedStarts,
        })),
      ),
    },
    contract: metrics(
      folds.filter((f) => f.era === "contract").flatMap((f) => f.paired),
    ),
    positions: ["F", "D", "G"].map((position) => ({
      position,
      ...metrics(all.filter((p) => p.position === position)),
    })),
    folds: folds.map(({ paired, ...meta }) => {
      function spearman(key: "grade" | "projectedImpact" | "draftValue") {
        const predicted = paired.map((p) => p[key]),
          actual = paired.map((p) => p.impact);
        return correlation(
          paired.map((p) => [
            rankBalance(predicted, p[key]),
            rankBalance(actual, p.impact),
          ]),
        );
      }
      return {
        ...meta,
        ...metrics(paired),
        spearman: {
          grade: spearman("grade"),
          impact: spearman("projectedImpact"),
          value: spearman("draftValue"),
        },
      };
    }),
  };
  const rows = seasons.flatMap((s) => s.rows);
  if (!rows.length) return { validation, fit: null };
  const { F, D, G } = combine(fitPlayers(rows));
  return {
    validation,
    fit: {
      version: 1,
      impactVersion: data.impactVersion,
      through: Math.max(...seasons.map((s) => s.year)),
      samples: rows.length,
      F,
      D,
      G,
    },
  };
}
