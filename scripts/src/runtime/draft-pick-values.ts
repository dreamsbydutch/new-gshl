import { draftChoiceCounts } from "./draft-choice-odds";
import outcome from "./draft-outcome-fit.json";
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
  salary?: number | null;
  fullName?: string;
};
const [minAge, maxAge] = fit.ages as [number, number];
// Unknown ages use 28, the middle of the league's established-player range.
const ageIndex = (age?: number | null) =>
  Math.min(maxAge, Math.max(minAge, age && age > 0 ? age : 28)) - minAge;

// 25 points per NHL season grade above that season's league roster cutoff.
// The forecast includes zero production for departures from the NHL.
// Curves are fitted by exact age and fall (never rise) with age at each grade.
export function playingPoints(grade: number, age?: number | null, horizon = 1) {
  const ages = fit.value[Math.min(3, Math.max(1, horizon)) - 1]!;
  const x = (grade - 49) / 8;
  const i = Math.min(4, Math.floor(x));
  // Compare at the requested grade so extrapolated elite curves cannot cross.
  return Math.min(
    ...ages
      .slice(0, ageIndex(age) + 1)
      .map((values) =>
        x < 0
          ? values[0]! * Math.max(0, 1 + x)
          : values[i]! + (x - i) * (values[i + 1]! - values[i]!),
      ),
  );
}

export const capPointsPerMillion = fit.capPointsPerMillion;
export function signingTerms(grade: number, age?: number | null, rfa = false) {
  if (rfa) {
    const n = fit.rfaTerms.reduce((a, b) => a + b, 0);
    return fit.rfaTerms.map((count) => (count + 1) / (n + 4));
  }
  const b = Math.max(0, Math.min(5, Math.floor((grade - 45) / 8)));
  // Ages within two years contribute with triangular weights (1, 2/3, 1/3).
  const a = ageIndex(age);
  const cohort = [0, 0, 0, 0];
  for (let d = -2; d <= 2; d++) {
    const counts = fit.terms[a + d]?.[b];
    if (counts)
      counts.forEach((n, t) => {
        cohort[t] = cohort[t]! + ((3 - Math.abs(d)) / 3) * n;
      });
  }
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
function decreasing(values: number[]) {
  const blocks: { mean: number; size: number }[] = [];
  for (const mean of values) {
    blocks.push({ mean, size: 1 });
    while (blocks.length >= 2 && blocks.at(-2)!.mean < blocks.at(-1)!.mean) {
      const b = blocks.pop()!,
        a = blocks.pop()!,
        size = a.size + b.size;
      blocks.push({ mean: (a.mean * a.size + b.mean * b.size) / size, size });
    }
  }
  return blocks.flatMap((b) => Array<number>(b.size).fill(b.mean));
}
const curve = decreasing(observed);
function historical(depth: number) {
  const x = 10 * depth - 0.5,
    i = Math.max(0, Math.min(8, Math.floor(x)));
  return curve[i]! + (x - i) * (curve[i + 1]! - curve[i]!);
}

export const eliteReturnGrade = outcome.eliteGrade;
export const eliteSigningProbability = 0.95;

// Condition the historical term mix on signing, then apply the league's
// forecast for an elite returner. Salary is the first (drafted) contract quote.
export function draftedStarValue(
  grade: number,
  age: number | null | undefined,
  salary: number,
  keeperCost: number,
) {
  const weights = signingTerms(grade, age).slice(1);
  const signed = weights.reduce((sum, p) => sum + p, 0);
  let net = 0,
    option = 0;
  for (let year = 1; year <= 3; year++) {
    net +=
      0.8 ** year *
      (playingPoints(grade, age, year + 1) -
        (salary / 1e6) * capPointsPerMillion -
        keeperCost);
    option +=
      ((eliteSigningProbability * weights[year - 1]!) / signed) *
      Math.max(0, net);
  }
  const playing = playingPoints(grade, age);
  return { playing, option, total: playing + option };
}

export const historicalFirstPickPoints = historical(0);

export function buildPickValues(
  picks: readonly Slot[],
  available: readonly Prospect[],
  players: readonly Prospect[],
  availability: ReadonlyMap<string, number> = new Map(),
  horizon = 1,
  eliteRights: ReadonlySet<string> = new Set(),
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
              player: p,
              eliteReturn: eliteRights.has(p.id),
              id: p.id,
              grade: p.overallRating,
              weight: selected.has(p.id) ? 1 : (availability.get(p.id) ?? 1),
            },
          ]
        : [],
    )
    .filter((p) => p.weight > 0)
    .sort((a, b) => b.grade - a.grade || a.id.localeCompare(b.id));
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
  const simulation = adjusted ? draftChoiceCounts(ratings, slots) : undefined;
  const starValues = ratings.map(({ player, grade }) =>
    eliteRights.has(player.id) &&
    typeof player.salary === "number" &&
    player.salary > 0
      ? draftedStarValue(grade, player.age, player.salary, Math.round(low))
          .total
      : undefined,
  );
  const playing = ratings.map(({ grade, player }) =>
    playingPoints(grade, player.age, horizon),
  );
  const signingOdds = ratings.map(({ grade, player, eliteReturn }) =>
    eliteReturn
      ? eliteSigningProbability
      : 1 - signingTerms(grade, player.age)[0]!,
  );
  const rows = slots.map((slot, i) => {
    const depth = slots.length === 1 ? 0 : i / (slots.length - 1);
    const share =
      (historical(depth) - historical(1)) / (historical(0) - historical(1));
    const baseline = low + share * (high - low);
    let points = baseline,
      leader = -1,
      most = 0,
      signings = 0,
      counted = 0,
      eliteSelections = 0;
    if (simulation) {
      const ordinaryOption = fit.options[Math.min(9, Math.floor(10 * depth))]!;
      simulation.counts[i]!.forEach((count, j) => {
        if (!count) return;
        const probability = count / simulation.draws;
        counted += count;
        signings += count * signingOdds[j]!;
        if (ratings[j]!.eliteReturn) eliteSelections += count;
        if (count > most) {
          most = count;
          leader = j;
        }
        const star = starValues[j];
        // An elite selection delivers its full economic value. For ordinary
        // players, trust the historical slot as the choice becomes diffuse.
        const value = star ?? playing[j]! + ordinaryOption;
        points +=
          probability *
          (star === undefined ? probability : 1) *
          (value - baseline);
      });
    }
    const band = outcome.bands[Math.floor((10 * i) / slots.length)]!;
    const { intercept, amplitude, shape } = outcome.curve;
    return {
      expectedImpact: intercept + amplitude * (1 - i / slots.length) ** shape,
      impactLow: band.p10,
      impactHigh: band.p90,
      eliteImpactRate: band.eliteRate,
      keeperProbability:
        counted && !slot.playerId ? signings / counted : undefined,
      historicalPoints: Math.round(historical(depth)),
      round: slot.round,
      pick: slot.pick,
      points: Math.round(points),
      trendPoints: Math.round(high + depth * (low - high)),
      adjusted,
      eliteSelectionProbability:
        simulation && eliteRights.size
          ? eliteSelections / simulation.draws
          : undefined,
      favorite:
        leader >= 0
          ? {
              id: ratings[leader]!.id,
              name: ratings[leader]!.player.fullName,
              probability: most / simulation!.draws,
            }
          : undefined,
    };
  });
  // An earlier open pick can always choose the same player. Smooth sampling
  // noise within open runs; a recorded selection changes the information set.
  for (let start = 0; start < rows.length; ) {
    if (slots[start]!.playerId) {
      start++;
      continue;
    }
    let end = start + 1;
    while (end < rows.length && !slots[end]!.playerId) end++;
    const smoothed = decreasing(rows.slice(start, end).map((r) => r.points));
    smoothed.forEach((p, i) => {
      rows[start + i]!.points = Math.round(p);
    });
    start = end;
  }
  return rows;
}
