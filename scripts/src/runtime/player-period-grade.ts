import {
  isPlayoffSeasonType,
  MARKET_APPEARANCE_VERSION,
  MARKET_RATING_VERSION,
  PLAYER_SEASON_MARKET_VERSION,
} from "../../../src/lib/utils/domain/rating-versions";
import { marketForYear, periodValue } from "./fantasy-market";
import { nhlSeasonWeeks } from "./nhl-fantasy-impact";
import { goalieWinWeight } from "./player-day-grade";
import reference from "./player-period-reference.json";
import goalieWeekReferences from "./goalie-week-reference.json";

export type Role = "F" | "D" | "G";
export type Period = "week" | "split" | "total" | "nhl" | "career";
export type Observation = {
  position: Role;
  impact: number;
  goalieRelief?: true;
};
export type Curve = { downside: number; strong: number; elite: number };
export type Benchmark = Record<Role, Curve>;
export type Stats = Record<string, unknown>;

// A utility start is shared by forwards and defense in the 6:3 starting ratio.
export const scoringShare = { F: 20 / 33, D: 10 / 33, G: 3 / 33 } as const;

function quantile(sorted: number[], fraction: number) {
  const i = (sorted.length - 1) * fraction;
  const lo = Math.floor(i);
  return sorted[lo]! + (i - lo) * (sorted[Math.ceil(i)]! - sorted[lo]!);
}

// Target 15% strong and 3% elite across active lines. A reference season's
// population fixes the thresholds. A new cohort is never sorted into quotas.
export function fitPositions(rows: readonly Observation[]): Benchmark {
  const result = {} as Benchmark;
  for (const p of ["F", "D", "G"] as const) {
    const values = rows
      .filter((r) => r.position === p)
      .map((r) => r.impact)
      .sort((a, b) => a - b);
    const ratio = (scoringShare[p] * rows.length) / values.length;
    if (
      values.length < 60 ||
      !values.every(Number.isFinite) ||
      0.15 * ratio >= 1
    )
      throw Error("Insufficient positional reference: " + p);
    const strong = quantile(values, 1 - 0.15 * ratio);
    const elite = quantile(values, 1 - 0.03 * ratio);
    const downside = -quantile(values, 0.1);
    if (!(downside > 0 && elite > strong && strong > 0))
      throw Error("Invalid reference spread: " + p);
    result[p] = { downside, strong, elite };
  }
  return result;
}

export function gradePosition(
  { position, impact }: Observation,
  reference: Benchmark,
) {
  if (!Number.isFinite(impact)) throw Error("Invalid contribution");
  const { downside, strong, elite } = reference[position];
  // Continuous at replacement, 75 and 90. Preserve order beyond the last knot.
  const score =
    impact < 0
      ? 50 / (1 - impact / downside)
      : impact <= strong
        ? 50 + (25 * impact) / strong
        : impact <= elite
          ? 75 + (15 * (impact - strong)) / (elite - strong)
          : 100 - 10 / (1 + (1.5 * (impact - elite)) / (elite - strong));
  return Math.round(100 * score) / 100;
}

export function periodGrade(
  observation: Observation | null,
  period: Period,
  seasonType: unknown = "RS",
) {
  const playoffs = isPlayoffSeasonType(seasonType);
  if (seasonType !== "RS" && !playoffs) throw Error("Unknown period phase");
  if (period === "nhl" && playoffs) throw Error("NHL regular seasons only");
  const key = playoffs ? `${period}-po` : period;
  return observation
    ? gradePosition(
        observation,
        observation.goalieRelief
          ? {
              ...reference.refs.week,
              G: goalieWeekReferences[playoffs ? "PO" : "RS"],
            }
          : reference.refs[key as keyof typeof reference.refs],
      )
    : null;
}

function count(row: Stats, key: string) {
  const v = row[key];
  if (
    (typeof v !== "number" && typeof v !== "string") ||
    String(v).trim() === "" ||
    !Number.isFinite(+v) ||
    +v < 0 ||
    (key !== "TOI" && !Number.isSafeInteger(+v))
  )
    throw Error("Invalid " + key);
  return +v;
}

/** Reuse the market simulator and the same historical category masks.
 * Only the win component is regressed. The raw contribution remains available. */
export function periodScorer(year: number, categories?: string[], minimum = 2) {
  const market = marketForYear(year, categories, minimum);
  const winRate = market.model.G.W / market.model.G.GP;
  return (
    row: Stats,
    period: Exclude<Period, "career">,
    goalieMinutes?: readonly number[],
  ): Observation | null => {
    const nhl = period === "nhl";
    const n = count(row, nhl ? "GP" : "GS");
    // GSHL seasons keep the standard schedule. Shortened NHL seasons are scored
    // over the weeks played and reported on the full-season scale.
    const weeks = nhl ? nhlSeasonWeeks(year) : undefined;
    if (weeks !== undefined && n > weeks * 4)
      throw Error("Invalid NHL workload");
    if (!n) return null;
    const position = row.posGroup;
    if (position !== "G" && position !== "F" && position !== "D")
      throw Error("Unknown position");
    if (
      !nhl &&
      (row.ratingAppearances !== n ||
        typeof row.Rating !== "number" ||
        !Number.isFinite(row.Rating) ||
        (period === "week"
          ? row.ratingVersion !== MARKET_APPEARANCE_VERSION
          : row.ratingVersion !== MARKET_RATING_VERSION &&
            row.ratingVersion !== PLAYER_SEASON_MARKET_VERSION))
    )
      throw Error("Unverified market contribution");
    const scope = period === "week" ? "week" : "season";
    if (position !== "G") {
      if (!nhl) return { position, impact: Number(row.Rating) };
      const raw = Object.fromEntries(
        ["G", "A", "P", "PPP", "SOG", "HIT", "BLK"].map((k) => [
          k,
          count(row, k),
        ]),
      );
      return {
        position,
        impact:
          100 *
          periodValue(
            raw,
            position === "F" ? n : 0,
            position === "D" ? n : 0,
            0,
            market,
            scope,
            weeks,
          ),
      };
    }
    const raw = Object.fromEntries(
      ["GA", "SV", "SA", "TOI"].map((k) => [k, count(row, k)]),
    );
    if (market.rules.shutouts) raw.SO = count(row, "SO");
    const wins = count(row, "W");
    if (wins > n) throw Error("Wins exceed appearances");
    const simulate = (W: number) =>
      100 * periodValue({ ...raw, W }, 0, 0, n, market, scope, weeks);
    const expected = winRate * n,
      low = Math.floor(expected);
    // An integer weekly category can tie. Interpolate outcomes, never category counts.
    const neutral =
      scope === "week"
        ? simulate(low) * (1 - (expected - low)) +
          simulate(Math.ceil(expected)) * (expected - low)
        : simulate(expected);
    const observed = simulate(wins);
    const goalieRelief = scope === "week" && goalieMinutes !== undefined;
    if (
      goalieRelief &&
      (goalieMinutes.length !== n ||
        goalieMinutes.some((value) => !Number.isFinite(value) || value < 0))
    )
      throw Error(
        "Goalie relief grading requires one duration per counted appearance",
      );
    // Accumulate evidence from individual outings. A full start supplies full
    // weight even when accompanied by a brief relief appearance.
    const minutes = goalieRelief
      ? Math.min(
          1,
          Math.hypot(...goalieMinutes.map((value) => Math.min(1, value / 55))),
        )
      : Math.min(1, raw.TOI / 55);
    return {
      position,
      impact: minutes * (neutral + goalieWinWeight * (observed - neutral)),
      ...(goalieRelief ? { goalieRelief: true as const } : {}),
    };
  };
}
