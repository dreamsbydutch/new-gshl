import { GSHL_PERFORMANCE_RATING_VERSION } from "./gshl-performance-rating";

/** Use a round on each side of the selection, including the selected player.
 * Pool adjacent windows that rise with draft depth (isotonic regression).
 * Every pick in a pooled block faces the same benchmark. */
export function slotExpectations(total: readonly number[], teamCount: number) {
  const blocks: { sum: number; size: number }[] = [];
  for (let i = 0; i < total.length; i++) {
    const window = total.slice(Math.max(0, i - teamCount), i + teamCount + 1);
    const block = {
      sum: window.reduce((s, x) => s + x, 0) / window.length,
      size: 1,
    };
    while (blocks.length) {
      const prev = blocks[blocks.length - 1]!;
      if (prev.sum / prev.size >= block.sum / block.size) break;
      blocks.pop();
      block.sum += prev.sum;
      block.size += prev.size;
    }
    blocks.push(block);
  }
  return blocks.flatMap(({ sum, size }) =>
    Array<number>(size).fill(sum / size),
  );
}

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
