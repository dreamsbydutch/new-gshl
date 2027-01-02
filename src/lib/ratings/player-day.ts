import { marketForYear, periodValue } from "./fantasy-market";
import { goalieKeys, skaterKeys } from "./nhl-fantasy-impact";

// Rulebook 1.1. Utility shares the skater categories. Bench depth belongs
// to the replacement model and does not add scoring slots.
const activeSkaters = 6 + 3 + 1;
const activeGoalies = 1;
const slotLeverage =
  goalieKeys.length / activeGoalies / (skaterKeys.length / activeSkaters);

function goalieRank(rank: number) {
  // Scale the odds of distance from the median versus remaining headroom.
  // Ease in from 1 at the median to full leverage at either extreme.
  const distance = (rank - 50) / 50;
  const magnitude = Math.abs(distance);
  const multiplier = 1 + (slotLeverage - 1) * magnitude;
  const leveraged =
    50 +
    (50 * distance * multiplier) / (1 - magnitude + magnitude * multiplier);
  // Keep the downside. Award a quarter of the bonus at the 75th
  // percentile, rising to nearly all of it for exceptional games.
  return distance <= 0 ? leveraged : rank + (leveraged - rank) * distance ** 2;
}

export type Position = "F" | "D" | "G";
export type PlayedDay = {
  position: Position;
  raw: Record<string, number>;
  // Attached only by the source adapter after checking the exact NHL game.
  officialGoalieCounts?: Readonly<
    Record<"W" | "GA" | "SV" | "SA" | "TOI", number>
  >;
};
export type HistoricalDay = PlayedDay & { year: number };

export function validateDay({
  position,
  raw,
  officialGoalieCounts,
}: PlayedDay) {
  const fields =
    position === "G"
      ? ["W", "GA", "SV", "SA", "TOI"]
      : ["G", "A", "PPP", "SOG", "HIT", "BLK"];
  for (const key of fields) {
    const n = raw[key];
    if (
      n === undefined ||
      !Number.isFinite(n) ||
      n < 0 ||
      (key !== "TOI" && !Number.isSafeInteger(n))
    )
      throw Error("Missing or invalid daily " + key);
  }
  if (position === "G") {
    // Check the reviewed values again when replaying history or scoring a copy.
    const reviewed =
      officialGoalieCounts &&
      fields.every(
        (key) =>
          raw[key] ===
          officialGoalieCounts[key as keyof typeof officialGoalieCounts],
      );
    if (
      raw.TOI! <= 0 ||
      raw.W! > 1 ||
      (raw.SV! + raw.GA! !== raw.SA! && !reviewed)
    )
      throw Error("Inconsistent goalie line");
  } else if (raw.PPP! > raw.G! + raw.A!) {
    // Own and awarded goals can exceed shots, but PPP cannot exceed points.
    throw Error("Inconsistent skater line");
  }
}

// Midrank ties. Half an observation in each tail keeps unseen extremes finite.
function percentile(sorted: number[], value: number) {
  function bound(upper: boolean) {
    let lo = 0,
      hi = sorted.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (sorted[mid]! < value || (upper && sorted[mid] === value))
        lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  return (50 * (bound(false) + bound(true) + 1)) / (sorted.length + 1);
}

export type DayPools = Record<Position, number[]>;
export const goalieWinWeight = 0.25;

export function fitDayGrade(year: number, history: Iterable<HistoricalDay>) {
  return prepareDayGrades(year, history)(goalieWinWeight);
}

/** Share the expensive matchup simulations across win-weight trials.
 * Each trial recalibrates its own goalie percentiles on the same prior games. */
export function prepareDayGrades(
  year: number,
  history: Iterable<HistoricalDay>,
) {
  if (!Number.isInteger(year) || year < 2023)
    throw Error("Day grades require a prior-only market");
  return createDayMarket(year).fit(history, [year - 3, year - 2, year - 1]);
}

export function createDayMarket(year: number) {
  const market = marketForYear(year);
  const cache = new Map<string, number>();
  function impact(p: Position, raw: PlayedDay["raw"]) {
    const key =
      p === "G"
        ? [p, raw.W, raw.SV, raw.GA, raw.SA, raw.TOI].join()
        : [p, raw.G, raw.A, raw.PPP, raw.SOG, raw.HIT, raw.BLK].join();
    let v = cache.get(key);
    if (v === undefined) {
      v = periodValue(
        p === "G" ? raw : { ...raw, P: raw.G! + raw.A! },
        Number(p === "F"),
        Number(p === "D"),
        Number(p === "G"),
        market,
        "day",
      );
      if (!Number.isFinite(v)) throw Error("Invalid day impact");
      cache.set(key, v);
    }
    return v;
  }
  // Evaluate both binary outcomes. A fractional W inside the matchup
  // simulator would change category ties rather than scale their influence.
  const replacementWinRate = market.model.G.W / market.model.G.GP;
  function goalieOutcomes(raw: PlayedDay["raw"]) {
    const loss = impact("G", { ...raw, W: 0 });
    const win = impact("G", { ...raw, W: 1 });
    const neutral = loss + replacementWinRate * (win - loss);
    return { value: raw.W ? win : loss, neutral };
  }

  function blend(
    { value, neutral }: ReturnType<typeof goalieOutcomes>,
    weight: number,
  ) {
    return weight * value + (1 - weight) * neutral;
  }
  function fit(history: Iterable<HistoricalDay>, years: readonly number[]) {
    if (years.length !== 3 || new Set(years).size !== 3)
      throw Error("Three distinct reference seasons required");
    const skaters: Record<"F" | "D", number[]> = { F: [], D: [] };
    const goalies: ReturnType<typeof goalieOutcomes>[] = [];
    const cohorts = new Set<string>();
    for (const day of history) {
      if (!Number.isInteger(day.year) || !years.includes(day.year)) continue;
      validateDay(day);
      if (day.position === "G") goalies.push(goalieOutcomes(day.raw));
      else skaters[day.position].push(impact(day.position, day.raw));
      cohorts.add(day.year + day.position);
    }
    if (goalies.length < 1000) throw Error("Insufficient positional history");
    for (const pool of Object.values(skaters)) {
      if (pool.length < 1000) throw Error("Insufficient positional history");
      pool.sort((a, b) => a - b);
    }
    if (cohorts.size !== 9) throw Error("Missing position or season");
    return (winWeight: number) => {
      if (!Number.isFinite(winWeight) || winWeight < 0 || winWeight > 1)
        throw Error("Invalid goalie win weight");
      const pools = {
        ...skaters,
        G: goalies.map((o) => blend(o, winWeight)).sort((a, b) => a - b),
      };
      return Object.assign(scorer(pools, winWeight), { pools });
    };
  }
  function scorer(pools: DayPools, winWeight = goalieWinWeight) {
    return (day: PlayedDay) => {
      validateDay(day);
      const outcomes = day.position === "G" ? goalieOutcomes(day.raw) : null;
      const value = outcomes?.value ?? impact(day.position, day.raw);
      const rank = percentile(
        pools[day.position],
        outcomes ? blend(outcomes, winWeight) : value,
      );
      // A relief win or perfect save rate over a few minutes is weak evidence.
      const weight = day.position === "G" ? Math.min(1, day.raw.TOI! / 55) : 1;
      const grade = (r: number, scale: number) =>
        Math.round(100 * (50 + scale * (r - 50))) / 100;
      const leveraged = outcomes ? goalieRank(rank) : rank;
      // Halve the minutes adjustment below neutral before rounding. Keep
      // the diagnostic percentile and the signed market contribution intact.
      const scale = outcomes && leveraged < 50 ? (1 + weight) / 2 : weight;
      return {
        value,
        positionalGrade: grade(rank, weight),
        grade: grade(leveraged, scale),
      };
    };
  }
  return { fit, scorer };
}
