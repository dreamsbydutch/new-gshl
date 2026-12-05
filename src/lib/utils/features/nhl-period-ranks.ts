import { z } from "zod";
export const periodMetricSchema = z.object({
  value: z.number(),
  rank: z.number().int().positive(),
  count: z.number().int().positive(),
});
export const periodRanksSchema = z.object({
  played: z.boolean(),
  metrics: z.record(periodMetricSchema),
});

export function periodRating(
  peers: readonly { id: number; stats: Record<string, number | null> }[],
  playerId: number,
  group: "F" | "D" | "G",
) {
  const fields =
    group === "G" ? ["W", "SV", "SVP", "GAA"] : ["P", "SOG", "HIT", "BLK"];
  const eligible = peers.filter((p) =>
    fields.every((f) => Number.isFinite(p.stats[f])),
  );
  if (!eligible.some((p) => p.id === playerId)) return null;
  const scores = new Map(eligible.map((p) => [p.id, 0]));
  for (const field of fields) {
    const direction = field === "GAA" ? -1 : 1;
    const sorted = [...eligible].sort(
      (a, b) => direction * (a.stats[field]! - b.stats[field]!),
    );
    for (let i = 0; i < sorted.length; ) {
      let end = i + 1;
      while (
        end < sorted.length &&
        sorted[end]!.stats[field] === sorted[i]!.stats[field]
      )
        end++;
      const percentile =
        sorted.length === 1 ? 50 : (50 * (i + end - 1)) / (sorted.length - 1);
      for (const peer of sorted.slice(i, end))
        scores.set(peer.id, scores.get(peer.id)! + percentile / fields.length);
      i = end;
    }
  }
  const rounded = [...scores.values()].map(
    (value) => Math.round(value * 10) / 10,
  );
  return rankMetric(Math.round(scores.get(playerId)! * 10) / 10, rounded);
}
export function rankMetric(
  value: number | null,
  values: readonly (number | null)[],
  inverse = false,
) {
  if (value === null || !Number.isFinite(value)) return null;
  const measured = values.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  return {
    value,
    rank: 1 + measured.filter((v) => (inverse ? v < value : v > value)).length,
    count: measured.length,
  };
}
