import { logisticGrade } from "../utils/domain/logistic-grade";
/** Shared matchup simulation for production and offline calibration. All years are season ending years, TOI is minutes. */
export const skaterKeys = ["G", "A", "P", "PPP", "SOG", "HIT", "BLK"] as const;
export const goalieKeys = ["W", "GAA", "SVP"] as const;
type Skater = Record<(typeof skaterKeys)[number], number>;
type Goalie = {
  SO?: number;
  W: number;
  GA: number;
  TOI: number;
  SA: number;
  SV: number;
};
export type Line = { playerId: string; GP: number } & (
  | (Skater & { posGroup: "F" | "D" })
  | (Goalie & { posGroup: "G" })
);
export type Side = Skater & Goalie & { qualified: boolean };
export type Game = { year: number; home: Side; away: Side; margin: number };
export const policy = {
  version: "nhl-fantasy-impact-preview-v3",
  specialistThreshold: 0.75,
  scarcityPremium: 0.125,
  spotStartDiscount: 0.25,
  specialistDiscount: 0.45,
  weeks: 26,
  // Six forwards, three D, one utility, one goalie and four bench slots.
  depth: { F: 9, D: 4, G: 2 },
  minGames: { F: 30, D: 30, G: 15 },
  categoryShare: 0.5,
  rateShare: 0.2,
  rateFloor: 40,
};
/** Typical team schedule by season ending year. Partial current seasons stay
 * at full length, so their totals accumulate instead of being paced. */
export const nhlSeasonGames = (year: number) =>
  year === 2013
    ? 48
    : year === 2020
      ? 70
      : year === 2021
        ? 56
        : year >= 2027
          ? 84
          : 82;
export const nhlSeasonWeeks = (year: number) =>
  (policy.weeks * nhlSeasonGames(year)) / 82;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => sum(xs) / xs.length;
const clip = (x: number) => Math.min(1, Math.max(-1, x));
const won = (margin: number, home: boolean) =>
  Number(home ? margin >= 0 : margin > 0);
const skaterMargins = (a: Side, b: Side) => skaterKeys.map((k) => a[k] - b[k]);
export function contexts(games: readonly Game[]) {
  if (!games.length) throw Error("Empty matchup sample");
  return games.flatMap((g) =>
    [true, false].map((home) => {
      const t = home ? g.home : g.away,
        o = home ? g.away : g.home;
      const margins = skaterMargins(t, o);
      const margin = home ? g.margin : -g.margin;
      return {
        home,
        t,
        o,
        margins,
        margin,
        skaterScore: sum(margins.map(Math.sign)),
      };
    }),
  );
}
type Context = ReturnType<typeof contexts>[number];
export type Impact = { categories: number[]; wins: number };
const empty = (): Impact => ({
  categories: Array<number>(10).fill(0),
  wins: 0,
});
function scale(x: Impact, n: number): Impact {
  return { categories: x.categories.map((c) => c * n), wins: x.wins * n };
}

// Linear interpolation between adjacent integer counts. Integrate the possible
// category outcomes jointly against each actual score, including home advantage.
export function skaterImpact(delta: number[], sample: Context[]): Impact {
  const result = empty();
  const probabilities = new Float64Array(delta.length + 1);
  for (const { margin, margins, home } of sample) {
    let base = margin,
      uncertain = 0;
    probabilities[0] = 1;
    for (let i = 0; i < delta.length; i++) {
      const m = margins[i]!,
        next = clip(m + delta[i]!),
        before = Math.sign(m);
      result.categories[i] = result.categories[i]! + (next - before) / 2;
      const floor = Math.floor(next),
        p = next - floor;
      base += floor - before;
      if (!p) continue;
      uncertain++;
      probabilities[uncertain] = 0;
      for (let j = uncertain; j > 0; j--)
        probabilities[j] =
          probabilities[j]! * (1 - p) + probabilities[j - 1]! * p;
      probabilities[0] = probabilities[0] * (1 - p);
    }
    let expected = 0;
    for (let j = 0; j <= uncertain; j++)
      expected += probabilities[j]! * won(base + j, home);
    result.wins += expected - won(margin, home);
  }
  return scale(result, policy.weeks / sample.length);
}

type Netminder = Extract<Line, { posGroup: "G" }>;
function scenarios(n: number, p: number) {
  let weights = [1];
  for (let i = 0; i < n; i++)
    weights = Array.from(
      { length: i + 2 },
      (_, j) => (weights[j] ?? 0) * (1 - p) + (weights[j - 1] ?? 0) * p,
    );
  return weights;
}
export function goalieRules(enabled: ReadonlySet<string>, minimum: number) {
  const weights = ["W", "GAA", "SVP", "SV", "SO"].map((k) =>
    Number(enabled.has(k)),
  );
  const [wins = 0, gaa = 0, svp = 0, saves = 0, shutouts = 0] = weights;
  return { minimum, wins, gaa, svp, saves, shutouts, count: sum(weights) };
}
const currentGoalieRules = goalieRules(new Set(goalieKeys), 2);

function goalieOutcomes(
  player: Netminder,
  sample: Context[],
  weeks: number,
  rules = currentGoalieRules,
) {
  const result = empty();
  // Four possible appearances per week. Conditional wins cannot exceed appearances.
  const appearances = scenarios(4, player.GP / (weeks * 4));
  const wins = appearances.map((_, n) => scenarios(n, player.W / player.GP));
  for (const { home, t, o, skaterScore } of sample) {
    // Approximate the other goalie's contribution with half the observed workload.
    // Blank official categories identify a team below the two-appearance minimum.
    const partner = t.qualified ? Math.max(1, Math.round(t.TOI / 120)) : 0;
    const fraction = partner ? 0.5 : 0;
    for (let n = 0; n <= 4; n++) {
      const share = n / player.GP;
      const qualified = partner + n >= rules.minimum;
      const status = Number(qualified) - Number(o.qualified);
      const both = qualified && o.qualified;
      const gaa = !rules.gaa
        ? 0
        : both
          ? Math.sign(
              o.GA * (fraction * t.TOI + share * player.TOI) -
                o.TOI * (fraction * t.GA + share * player.GA),
            )
          : status;
      const svp = !rules.svp
        ? 0
        : both
          ? Math.sign(
              o.SA * (fraction * t.SV + share * player.SV) -
                o.SV * (fraction * t.SA + share * player.SA),
            )
          : status;
      const extra =
        rules.saves || rules.shutouts
          ? both
            ? rules.saves *
                Math.sign(fraction * t.SV + share * player.SV - o.SV) +
              rules.shutouts *
                Math.sign(
                  fraction * (t.SO ?? 0) +
                    share * (player.SO ?? 0) -
                    (o.SO ?? 0),
                )
            : (rules.saves + rules.shutouts) * status
          : 0;
      result.categories[7] =
        result.categories[7]! + (appearances[n]! * extra) / 2;
      for (let w = 0; w <= n; w++) {
        const weight = appearances[n]! * wins[n]![w]!;
        const win = !rules.wins
          ? 0
          : both
            ? Math.sign(Math.round(fraction * t.W) + w - o.W)
            : status;
        result.categories[7] = result.categories[7] + (weight * win) / 2;
        result.categories[8] = result.categories[8]! + (weight * gaa) / 2;
        result.categories[9] = result.categories[9]! + (weight * svp) / 2;
        result.wins +=
          weight * won(skaterScore + win + gaa + svp + extra, home);
      }
    }
  }
  return scale(result, weeks / sample.length);
}

export function goalieImpact(
  x: Netminder,
  ref: Netminder,
  sample: Context[],
  rules = currentGoalieRules,
  weeks = policy.weeks,
): Impact {
  // Only charge the occupied portion of a season for a short stint.
  const active = Math.min(1, x.GP / ref.GP);
  const a = goalieOutcomes(x, sample, weeks * active, rules),
    b = scale(goalieOutcomes(ref, sample, weeks, rules), active);
  // Simulate the weeks played, then report full-season-equivalent impact.
  return scale(
    {
      wins: a.wins - b.wins,
      categories: a.categories.map((v, i) => v - b.categories[i]!),
    },
    policy.weeks / weeks,
  );
}

export function replacementMarket(
  rosterRate: number,
  availableRates: number[],
  teams: number,
) {
  const targets = [...availableRates].sort((a, b) => b - a).slice(0, teams);
  const options = availableRates.filter(
    (rate) => rate > 0 && rate >= policy.specialistThreshold * rosterRate,
  ).length;
  // One suitable option per team is the midpoint of the scarcity curve.
  const scarcity = teams / (teams + options);
  // Average the individual Poisson probabilities, not the players' rates.
  const obtainable = mean(targets.map((rate) => 1 - Math.exp(-rate)));
  const supply = (1 - scarcity + obtainable) / 2;
  return { available: mean(targets), options, scarcity, obtainable, supply };
}

export function fit(games: Game[], players: Line[], teams: number) {
  const sample = contexts(games);
  if (!Number.isInteger(teams) || teams < 2) throw Error("Invalid league size");
  // Estimate the chance that one additional category point decides a matchup.
  const leverage = mean(
    sample.map((c) => won(c.margin + 1, c.home) - won(c.margin - 1, c.home)),
  );
  if (!leverage) throw Error("No competitive matchups");
  const rates = skaterKeys.map(
    (_, i) => 1 / Math.max(1, mean(sample.map((c) => Math.abs(c.margins[i]!)))),
  );
  const qualified = sample.map((c) => c.t).filter((t) => t.qualified);
  if (!qualified.length) throw Error("No qualified goalies");
  const sv = sum(qualified.map((t) => t.SV)) / sum(qualified.map((t) => t.SA));
  const ga = sum(qualified.map((t) => t.GA)) / sum(qualified.map((t) => t.TOI));
  // Seed depth by contribution in units of typical weekly category margins.
  const goalieMargins = sample.filter((c) => c.t.qualified && c.o.qualified);
  if (!goalieMargins.length) throw Error("No paired goalie results");
  const spreads = [
    (t: Side) => t.W,
    (t: Side) => t.SV - sv * t.SA,
    (t: Side) => ga * t.TOI - t.GA,
  ].map((fn) =>
    Math.max(1, mean(goalieMargins.map((c) => Math.abs(fn(c.t) - fn(c.o))))),
  );
  const seed = (p: Line) =>
    p.posGroup === "G"
      ? p.W / spreads[0]! +
        (p.SV - sv * p.SA) / spreads[1]! +
        (ga * p.TOI - p.GA) / spreads[2]!
      : sum(skaterKeys.map((k, i) => p[k] * rates[i]!));
  function pool(pos: Line["posGroup"]) {
    const start = teams * policy.depth[pos];
    const rows = players
      .filter((p) => p.posGroup === pos && p.GP >= policy.minGames[pos])
      .sort(
        (a, b) => seed(b) - seed(a) || a.playerId.localeCompare(b.playerId),
      );
    if (rows.length < start + teams)
      throw Error("Incomplete replacement pool for " + pos);
    return { roster: rows.slice(0, start), available: rows.slice(start) };
  }
  const pools = { F: pool("F"), D: pool("D") };
  function skaters(pos: "F" | "D") {
    const rows = pools[pos].available
      .slice(0, teams)
      .filter((p) => p.posGroup !== "G");
    return skaterKeys.map(
      (k) => sum(rows.map((p) => p[k])) / sum(rows.map((p) => p.GP)),
    );
  }
  // A manager can target a single stat from either position for a utility start.
  // Compare one specialist per team on each side of the roster cutoff.
  function perGame(group: "roster" | "available") {
    const rows = [...pools.F[group], ...pools.D[group]].filter(
      (p) => p.posGroup !== "G",
    );
    return skaterKeys.map((k) => rows.map((p) => p[k] / p.GP));
  }
  const roster = perGame("roster").map((values) =>
    mean(values.sort((a, b) => b - a).slice(0, teams)),
  );
  const market = perGame("available").map((values, i) =>
    replacementMarket(roster[i]!, values, teams),
  );
  const supply = market.map((m) => m.supply);
  const weights = supply.map(
    (s) => 1 + policy.scarcityPremium * (1 - s) - policy.spotStartDiscount * s,
  );
  const goalies = pool("G")
    .available.slice(0, teams)
    .filter((p) => p.posGroup === "G");
  const avg = (k: Exclude<keyof Goalie, "SO"> | "GP") =>
    mean(goalies.map((p) => p[k]));
  const G: Netminder = {
    playerId: "reference",
    posGroup: "G",
    GP: avg("GP"),
    W: avg("W"),
    TOI: avg("TOI"),
    SA: avg("SA"),
    SV: avg("SV"),
    GA: avg("GA"),
  };
  return {
    leverage,
    F: skaters("F"),
    D: skaters("D"),
    G,
    spotStarts: { roster, market, supply, weights, rates },
  };
}

export function adjustForSpotStarts(
  delta: number[],
  {
    rates,
    supply,
    weights,
  }: Pick<ReturnType<typeof fit>["spotStarts"], "rates" | "supply" | "weights">,
  scope: "playerSeason" | "lineup" | "keeper" = "playerSeason",
) {
  // Compare edges in units of typical weekly margins. The part of either
  // leading peripheral beyond the third-best edge gets less credit.
  const support = delta
    .map((v, i) => Math.max(0, v * rates[i]!))
    .sort((a, b) => b - a)[2]!;
  return delta.map((v, i) => {
    // Scoring events affect linked categories. Only peripherals get a
    // further concentration discount beyond the market adjustment.
    const excess = i < 4 ? 0 : Math.max(0, v - support / rates[i]!);
    const category = skaterKeys[i];
    const discount =
      scope === "playerSeason" && (category === "SOG" || category === "BLK")
        ? policy.specialistDiscount / 2
        : policy.specialistDiscount;
    return v * weights[i]! - excess * discount * supply[i]!;
  });
}

export function evaluate(
  x: Line,
  model: ReturnType<typeof fit>,
  sample: Context[],
  adjust = true,
  weeks = policy.weeks,
  scope: "playerSeason" | "keeper" | "keeperTraining" = "playerSeason",
) {
  if (x.posGroup === "G")
    return goalieImpact(x, model.G, sample, undefined, weeks);
  // Weekly margins use the weeks played. skaterImpact always totals a
  // standard season, so shortened seasons share the full-season scale.
  // Allow for roughly two unfilled starts per full defensive slot
  // when piecing together waiver replacements over a contract season.
  const replacementGames =
    scope === "keeperTraining" && x.posGroup === "D" ? 0.98 * x.GP : x.GP;
  const delta = skaterKeys.map(
    (k, i) => (x[k] - model[x.posGroup][i]! * replacementGames) / weeks,
  );
  return skaterImpact(
    adjust
      ? adjustForSpotStarts(
          delta,
          model.spotStarts,
          scope === "keeperTraining" ? "keeper" : scope,
        )
      : delta,
    sample,
  );
}
export function value(impact: Impact, leverage: number) {
  return (
    (1 - policy.categoryShare) * impact.wins +
    policy.categoryShare * leverage * sum(impact.categories)
  );
}
export function efficiencyBlend(x: Line, total: number) {
  const target = x.posGroup === "G" ? 55 : 82;
  return (
    total *
    (1 -
      policy.rateShare +
      (policy.rateShare * target) / Math.max(policy.rateFloor, x.GP))
  );
}
export function rating(total: number, anchor: number) {
  if (!(anchor > 0) || !Number.isFinite(total))
    throw Error("Invalid rating inputs");
  return logisticGrade(total, anchor);
}
