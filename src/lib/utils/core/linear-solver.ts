/**
 * Solves a dense square linear system Ax = b via Gauss-Jordan elimination with
 * partial pivoting. Runtime-pure so it can be shared across domain models.
 */
export function solveLinearSystem(
  matrix: readonly (readonly number[])[],
  rhs: readonly number[],
  unstableErrorMessage: string,
  nonFiniteErrorMessage?: string,
): number[] {
  const n = rhs.length;
  const augmented = matrix.map((row, i) => [...row, rhs[i]!]);

  for (let j = 0; j < n; j++) {
    let pivot = j;
    for (let i = j + 1; i < n; i++) {
      if (Math.abs(augmented[i]![j]!) > Math.abs(augmented[pivot]![j]!)) {
        pivot = i;
      }
    }
    [augmented[j], augmented[pivot]] = [augmented[pivot]!, augmented[j]!];
    const divisor = augmented[j]![j]!;
    if (!Number.isFinite(divisor) || Math.abs(divisor) < 1e-12) {
      throw new Error(unstableErrorMessage);
    }
    for (let k = j; k <= n; k++) {
      augmented[j]![k] = augmented[j]![k]! / divisor;
    }
    for (let i = 0; i < n; i++) {
      if (i !== j) {
        const multiplier = augmented[i]![j]!;
        for (let k = j; k <= n; k++) {
          augmented[i]![k] = augmented[i]![k]! - multiplier * augmented[j]![k]!;
        }
      }
    }
  }

  const answer = augmented.map((row) => row[n]!);
  if (nonFiniteErrorMessage && answer.some((v) => !Number.isFinite(v))) {
    throw new Error(nonFiniteErrorMessage);
  }
  return answer;
}
