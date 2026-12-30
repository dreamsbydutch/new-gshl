function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}
export function standardized(values: number[]): number[] {
  const average = mean(values);
  const deviation = Math.sqrt(
    mean(values.map((value) => (value - average) ** 2)),
  );
  return values.map((value) =>
    deviation > 1e-9 ? (value - average) / deviation : 0,
  );
}

/** Score the entire league before grouping by conference. Weekly projections
 * weight grades by availability, live rosters by lineup assignment. */
export function rosterTalentScores(contributions: number[]) {
  return standardized(contributions).map((score) => ({
    score,
    talentRating: Math.max(0, Math.min(100, 50 + 25 * score)),
  }));
}
