import type { DraftPlayerProjection } from "../../types/draft-hub";

export function draftPosition(position: string) {
  return position === "F" || position === "D" || position === "G"
    ? position
    : null;
}

export function projectDraftPlayer(
  grade: number | null | undefined,
  position: string,
  fit: Record<
    "F" | "D" | "G",
    {
      replacement: number;
      knots: {
        grade: number;
        impact: number;
        starts: number;
        ovr: number;
        support: number;
        pooledSupport?: number;
      }[];
    }
  >,
): DraftPlayerProjection | null {
  const group = draftPosition(position);
  if (
    !group ||
    grade == null ||
    !Number.isFinite(grade) ||
    grade <= 0 ||
    grade > 100
  )
    return null;
  const { knots, replacement } = fit[group];
  const index = knots.findIndex((k) => k.grade >= grade);
  const high = index < 0 ? knots.length - 1 : index;
  const b = knots[high],
    a = knots[Math.max(0, high - 1)];
  if (!a || !b) return null;
  const t = a === b ? 0 : Math.min(1, (grade - a.grade) / (b.grade - a.grade));
  const estimate = (key: "impact" | "starts" | "ovr" | "support") =>
    a[key] + t * (b[key] - a[key]);
  let starts = estimate("starts");
  const minimum = 10;
  if (estimate("support") < minimum) {
    // Only the upper goalie tail can borrow pooled impact. Freeze workload
    // exactly where goalie evidence falls below the support threshold.
    if (
      group !== "G" ||
      a.pooledSupport == null ||
      b.pooledSupport == null ||
      a.pooledSupport + t * (b.pooledSupport - a.pooledSupport) < minimum
    )
      return null;
    let last = knots.length - 1;
    while (last >= 0 && knots[last]!.support < minimum) last--;
    const lower = knots[last],
      upper = knots[last + 1];
    if (!lower || !upper || grade <= lower.grade) return null;
    const limit = (lower.support - minimum) / (lower.support - upper.support);
    starts = lower.starts + limit * (upper.starts - lower.starts);
  }
  const impact = estimate("impact");
  return {
    draftOvr: Math.round(estimate("ovr")),
    draftValue: Math.round((impact - replacement) * 10) / 10,
    projectedStarts: Math.round(starts),
    projectedImpact: Math.round(impact * 10) / 10,
  };
}
