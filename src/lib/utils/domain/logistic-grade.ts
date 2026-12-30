/** 0–100 grade to two decimals: 50 at zero, 90 when impact equals the anchor. */
export function logisticGrade(impact: number, anchor: number): number {
  return (
    Math.round(10000 / (1 + Math.exp((-Math.log(9) * impact) / anchor))) / 100
  );
}
