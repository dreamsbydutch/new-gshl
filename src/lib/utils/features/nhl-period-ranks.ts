import { z } from "zod";
import type { PlayerPositionGroup } from "@gshl-types";
const DAY = 86_400_000;

export function seasonRatingWeeks(start: string, end: string, through: string) {
  const first = Date.parse(start);
  const last = Math.min(Date.parse(end), Date.parse(through));
  const weeks: { end: string; timestamp: number; days: number }[] = [];
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(last) ||
    last - first > 366 * DAY
  )
    return weeks;
  for (let day = first; day <= last; day += 7 * DAY) {
    const timestamp = Math.min(day + 6 * DAY, last);
    weeks.push({
      end: new Date(timestamp).toISOString().slice(0, 10),
      timestamp,
      days: (timestamp - day) / DAY + 1,
    });
  }
  return weeks;
}

export const periodMetricSchema = z.object({
  value: z.number(),
  rank: z.number().int().positive(),
  count: z.number().int().positive(),
});
export const periodRanksSchema = z.object({
  played: z.boolean(),
  metrics: z.record(periodMetricSchema),
});

export const rollingRanksSchema = z.object({
  week: periodRanksSchema.nullable(),
  fortnight: periodRanksSchema.nullable(),
  month: periodRanksSchema.nullable(),
});

export function periodRating(
  peers: readonly { id: number; stats: Record<string, number | null> }[],
  playerId: number,
  group: PlayerPositionGroup,
) {
  return periodRatings(peers, group).get(playerId) ?? null;
}

export function rankRatings<T>(scores: ReadonlyMap<T, number>) {
  const ordered = [...scores.values()].sort((a, b) => b - a);
  const ranks = new Map<number, number>();
  ordered.forEach((value, i) => {
    if (!ranks.has(value)) ranks.set(value, i + 1);
  });
  const result = new Map<T, { value: number; rank: number; count: number }>();
  for (const [id, value] of scores)
    result.set(id, { value, rank: ranks.get(value)!, count: ordered.length });
  return result;
}

export function periodRatings(
  peers: readonly { id: number; stats: Record<string, number | null> }[],
  group: PlayerPositionGroup,
) {
  const fields =
    group === "G" ? ["W", "SV", "SVP", "GAA"] : ["P", "SOG", "HIT", "BLK"];
  const eligible = peers.filter((p) =>
    fields.every((f) => Number.isFinite(p.stats[f])),
  );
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
  for (const [id, value] of scores) scores.set(id, Math.round(value * 10) / 10);
  return rankRatings(scores);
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
