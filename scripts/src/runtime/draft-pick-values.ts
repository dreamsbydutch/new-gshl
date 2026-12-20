import fit from "./contract-era-draft-fit.json";

type Slot = {
  pick: string;
  round: string;
  isSigning: boolean;
  playerId?: string | null;
};
type Prospect = {
  id: string;
  overallRating?: number | null;
  age?: number | null;
};
const ageGroup = (age?: number | null) =>
  age && age <= 26 ? 0 : age && age >= 32 ? 2 : 1;

// 25 points per NHL season grade above that season's league roster cutoff.
// The forecast includes zero production for departures from the NHL.
export function playingPoints(grade: number, age?: number | null, horizon = 1) {
  const values =
    fit.value[Math.min(3, Math.max(1, horizon)) - 1]![ageGroup(age)]!;
  const x = (grade - 49) / 8;
  if (x < 0) return values[0]! * Math.max(0, 1 + x);
  const i = Math.min(4, Math.floor(x));
  return values[i]! + (x - i) * (values[i + 1]! - values[i]!);
}

export const capPointsPerMillion = fit.capPointsPerMillion;
export function signingTerms(grade: number, age?: number | null, rfa = false) {
  if (rfa) {
    const n = fit.rfaTerms.reduce((a, b) => a + b, 0);
    return fit.rfaTerms.map((count) => (count + 1) / (n + 4));
  }
  const b = Math.max(0, Math.min(5, Math.floor((grade - 45) / 8)));
  const cohort = fit.terms[ageGroup(age)]![b]!;
  // Pool adjacent grades across ages as ten prior observations. Sparse elite
  // groups should not get certainty from a single successful signing.
  const nearby = fit.terms.flatMap((a) =>
    a.slice(Math.max(0, b - 1), Math.min(6, b + 2)),
  );
  const prior = [0, 1, 2, 3].map(
    (t) => nearby.reduce((sum, c) => sum + c[t]!, 0) + 1,
  );
  const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return cohort.map(
    (n, t) => (n + (10 * prior[t]!) / total(prior)) / (total(cohort) + 10),
  );
}

const observed = fit.selections.map((p, i) => p + fit.options[i]!);
// Pool adjacent reversals by sample band. An earlier pick retains the option
// to take any player who would have been available at a later pick.
const blocks: { mean: number; size: number }[] = [];
for (const mean of observed) {
  blocks.push({ mean, size: 1 });
  while (blocks.length >= 2 && blocks.at(-2)!.mean < blocks.at(-1)!.mean) {
    const b = blocks.pop()!,
      a = blocks.pop()!,
      size = a.size + b.size;
    blocks.push({ mean: (a.mean * a.size + b.mean * b.size) / size, size });
  }
}
const curve = blocks.flatMap((b) => Array<number>(b.size).fill(b.mean));
function historical(depth: number) {
  const x = 10 * depth - 0.5,
    i = Math.max(0, Math.min(8, Math.floor(x)));
  return curve[i]! + (x - i) * (curve[i + 1]! - curve[i]!);
}

export const historicalFirstPickPoints = historical(0);

export function buildPickValues(
  picks: readonly Slot[],
  available: readonly Prospect[],
  players: readonly Prospect[],
  availability: ReadonlyMap<string, number> = new Map(),
  horizon = 1,
) {
  const slots = picks
    .filter(
      (p) =>
        !p.isSigning && Number.isInteger(Number(p.pick)) && Number(p.pick) > 0,
    )
    .sort((a, b) => Number(a.pick) - Number(b.pick));
  const signed = new Set(
    picks.filter((p) => p.isSigning).map((p) => p.playerId),
  );
  const selected = new Set(slots.map((p) => p.playerId));
  const eligible = new Set(available.map((p) => p.id));
  const ratings = players
    .flatMap((p) =>
      (eligible.has(p.id) || selected.has(p.id)) &&
      !signed.has(p.id) &&
      typeof p.overallRating === "number" &&
      Number.isFinite(p.overallRating)
        ? [
            {
              grade: p.overallRating,
              weight: selected.has(p.id) ? 1 : (availability.get(p.id) ?? 1),
            },
          ]
        : [],
    )
    .sort((a, b) => b.grade - a.grade);
  const adjusted =
    slots.length > 0 &&
    ratings.reduce((s, p) => s + p.weight, 0) > slots.length;
  const width = Math.ceil(slots.length / 10);
  function mean(start: number) {
    let depth = 0,
      sum = 0;
    for (const p of ratings) {
      const end = depth + p.weight;
      sum +=
        p.grade *
        Math.max(0, Math.min(end, start + width) - Math.max(depth, start));
      depth = end;
      if (depth >= start + width) break;
    }
    return sum / width;
  }
  // A year's eligible class shifts the range. Additional forecast distance
  // shrinks the class signal toward the five-draft average.
  const shift = (grade: number, reference: number) =>
    (playingPoints(grade) - playingPoints(reference)) / (1 + horizon);
  const top = adjusted ? shift(mean(0), fit.opening) : 0;
  const bottom = adjusted ? shift(mean(slots.length - width), fit.closing) : 0;
  const low = Math.max(0, historical(1) + bottom),
    high = Math.max(low, historical(0) + top);
  return slots.map((slot, i) => {
    const depth = slots.length === 1 ? 0 : i / (slots.length - 1);
    const share =
      (historical(depth) - historical(1)) / (historical(0) - historical(1));
    return {
      round: slot.round,
      pick: slot.pick,
      points: Math.round(low + share * (high - low)),
      trendPoints: Math.round(high + depth * (low - high)),
      adjusted,
    };
  });
}
