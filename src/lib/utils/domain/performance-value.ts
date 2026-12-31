import { slotExpectations } from "./draft-merit";
import { GSHL_PERFORMANCE_RATING_VERSION } from "./gshl-performance-rating";

export function surplusValue(
  actual: number | null | undefined,
  expected: number | null,
) {
  return actual != null &&
    Number.isFinite(actual) &&
    expected !== null &&
    Number.isFinite(expected)
    ? actual - expected
    : null;
}

/** Retrospective benchmarks in performance-grade units. Lower order means
 * higher expectation (earlier pick). Equal slots share a fit. */
export function gradeExpectations(
  observations: { order: number; grade: number | null; version?: string }[],
  teamCount: number,
) {
  const rows = observations
    .filter(
      (row): row is { order: number; grade: number; version: string } =>
        row.version === GSHL_PERFORMANCE_RATING_VERSION &&
        Number.isFinite(row.order) &&
        row.grade !== null &&
        Number.isFinite(row.grade),
    )
    .sort((a, b) => a.order - b.order || b.grade - a.grade);
  const result = new Map<number, number>();
  if (rows.length < 3 || teamCount < 2) return result;
  const radius = Math.min(teamCount, Math.floor((rows.length - 1) / 2));
  const fitted = slotExpectations(
    rows.map((row) => row.grade),
    radius,
  );
  for (let start = 0; start < rows.length; ) {
    const order = rows[start]!.order;
    let end = start + 1;
    while (rows[end]?.order === order) end++;
    result.set(
      order,
      fitted.slice(start, end).reduce((a, b) => a + b, 0) / (end - start),
    );
    start = end;
  }
  return result;
}
