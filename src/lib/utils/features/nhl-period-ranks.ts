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
