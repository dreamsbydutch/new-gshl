type Slot = {
  pick: string;
  round: string;
  isSigning: boolean;
  playerId?: string | null;
};
type Prospect = { id: string; overallRating?: number | null };

// Mean actual minus expected RS rating in successive 10% depth bands.
// Contract-era public RS total ratings as of 2026-12-05. Rated non-signing
// selections by season (2021-22 through 2025-26): 188, 186, 175, 158, 156.
// Fit rating = 52.9020733 + span * ((lastPick - pick + 1) / lastPick).
// Each residual averages actual minus fitted ratings in its depth decile.
const contractEraSpan = 40.00630684597306;
const bandResiduals = [
  -1.562537, -0.610799, -0.878988, 2.523223, 3.890416, -1.314748, 1.107629,
  -2.741558, -0.778784, 0.416535,
];

function localHistoricalShare(share: number) {
  // Interpolate between band centers, anchoring both ends at zero residual.
  const depth = 1 - share;
  const scaled = depth * 10 - 0.5;
  const index = Math.floor(scaled);
  const left = bandResiduals[index] ?? 0;
  const right = bandResiduals[index + 1] ?? 0;
  const fraction =
    index < 0
      ? depth / 0.05
      : index >= 9
        ? (depth - 0.95) / 0.05
        : scaled - index;
  const residual = left + fraction * (right - left);
  // Shrink descriptive band differences halfway toward the fitted trend.
  return share + (0.5 * residual) / contractEraSpan;
}

export function buildPickValues(
  picks: readonly Slot[],
  available: readonly Prospect[],
  players: readonly Prospect[],
) {
  const slots = picks
    .filter(
      (p) =>
        !p.isSigning && Number.isInteger(Number(p.pick)) && Number(p.pick) > 0,
    )
    .sort((a, b) => Number(a.pick) - Number(b.pick));
  const last = Number(slots.at(-1)?.pick);
  const signed = new Set(
    picks.filter((p) => p.isSigning).map((p) => p.playerId),
  );
  const eligible = new Set([
    ...available.map((p) => p.id),
    ...slots.map((p) => p.playerId),
  ]);
  const ratings = players
    .flatMap((p) =>
      eligible.has(p.id) &&
      !signed.has(p.id) &&
      typeof p.overallRating === "number" &&
      Number.isFinite(p.overallRating)
        ? [p.overallRating]
        : [],
    )
    .sort((a, b) => b - a);
  const replacement = ratings[slots.length];
  function historicalPoints(pick: number) {
    return (1000 * (last - pick + 1)) / last;
  }
  if (!slots.length) return [];
  const high = historicalPoints(Number(slots[0]!.pick));
  const low = historicalPoints(last);
  const adjusted = replacement !== undefined;
  let ceiling = high;
  let floor = low;
  if (adjusted) {
    const band = Math.ceil(slots.length / 10);
    const mean = (start: number) =>
      ratings
        .slice(start, start + band)
        .reduce((sum, value) => sum + value, 0) / band;
    ceiling = (high + 10 * (mean(0) - replacement)) / 2;
    floor = (low + 10 * (mean(slots.length - band) - replacement)) / 2;
  }
  return slots.map((slot) => {
    const baseline = historicalPoints(Number(slot.pick));
    const share = high === low ? 1 : (baseline - low) / (high - low);
    const trendPoints = floor + share * (ceiling - floor);
    const points = floor + localHistoricalShare(share) * (ceiling - floor);
    return {
      round: slot.round,
      pick: slot.pick,
      points: Math.round(points),
      trendPoints: Math.round(trendPoints),
      adjusted,
    };
  });
}
