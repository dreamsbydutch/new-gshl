import type { ContractLength } from "@gshl-types";
export function calculateUfaProbabilities(
  entries: Array<{ id: string; score: number }>,
) {
  if (entries.length === 0) return [];
  if (entries.length === 1) return [{ id: entries[0]!.id, probability: 1 }];
  const scores = entries.map((entry) =>
    Number.isFinite(entry.score) ? entry.score : 0,
  );
  const max = scores.reduce((a, b) => Math.max(a, b), -Infinity);
  const weights = scores.map((score) => Math.exp((score - max) * 3));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const floor = Math.min(0.05, 1 / entries.length);
  const remainder = Math.max(0, 1 - entries.length * floor);
  return entries.map((entry, index) => ({
    id: entry.id,
    probability: floor + remainder * ((weights[index] ?? 0) / total),
  }));
}

export function calculateUfaFitScore(input: {
  years: ContractLength;
  franchisePerformance: number;
  ownerLadder: number;
  draftCapital: number;
  playerPerformance: number;
  rosterQuality: number;
  positionalOpportunity: number;
}) {
  const p = Math.max(0, Math.min(1, input.playerPerformance));
  const term = (input.years - 1) / 2;
  const rosterFit =
    (0.35 + 0.3 * p) * input.rosterQuality +
    (0.65 - 0.3 * p) * input.positionalOpportunity;
  return {
    rosterFit,
    score:
      0.25 * term +
      (0.1 + 0.1 * p) * input.franchisePerformance +
      0.25 * rosterFit +
      0.15 * input.ownerLadder +
      (0.25 - 0.1 * p) * input.draftCapital,
  };
}
