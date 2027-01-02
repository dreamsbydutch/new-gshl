import { seasonCategoryKey } from "../utils/domain/season-category";
import historical from "./historical-category-margins.json";
import reference from "./fantasy-market-reference.json";
import {
  adjustForSpotStarts,
  contexts,
  goalieImpact,
  goalieRules,
  evaluate,
  nhlSeasonWeeks,
  policy,
  rating,
  skaterImpact,
  skaterKeys,
  value,
  type Game,
  type Line,
  type Side,
} from "./nhl-fantasy-impact";
import type { DatabaseRecord } from "./types";

export const seasonAnchor = 1.8381563645880168;
const games: Game[] = reference.games.map((row) => {
  function side(offset: number): Side {
    return Object.fromEntries(
      reference.keys.map((k, i) => [
        k,
        k === "qualified" ? Boolean(row[offset + i]) : row[offset + i],
      ]),
    ) as Side;
  }
  return {
    year: row[0]!,
    margin: row[1]!,
    home: side(2),
    away: side(2 + reference.keys.length),
  };
});
const samples = new Map<number, ReturnType<typeof contexts>>();
export function marketForYear(
  year: number,
  categories?: readonly string[],
  minimum = 2,
) {
  if (!Number.isInteger(year) || year < 2009)
    throw Error("NHL season ending year required");
  const key = Math.min(year, 2026);
  const profile =
    reference.models[String(key) as keyof typeof reference.models];
  if (profile.G.posGroup !== "G") throw Error("Invalid goalie reference");
  const model = { ...profile, G: { ...profile.G, posGroup: "G" as const } };
  let sample = samples.get(key);
  if (!sample) {
    sample = contexts(
      games.filter((g) => (key >= 2023 ? g.year < key : g.year !== key)),
    );
    samples.set(key, sample);
  }
  const enabled = new Set(
    categories?.map(seasonCategoryKey) ?? [...skaterKeys, "W", "GAA", "SVP"],
  );
  const prior = categories
    ? historical.seasons[String(year) as keyof typeof historical.seasons]
    : undefined;
  if (prior) {
    const sides = prior.games.map((row) => {
      function side(offset: number) {
        return Object.fromEntries(
          historical.keys.map((k, i) => [
            k,
            k === "qualified" ? Boolean(row[offset + i]) : row[offset + i],
          ]),
        ) as Side & { PM: number; PIM: number };
      }
      return {
        year,
        margin: row[0]!,
        home: side(1),
        away: side(1 + historical.keys.length),
      };
    });
    sample = contexts(sides);
    for (const c of sample) {
      const a = c.t as Side & { PM: number; PIM: number },
        b = c.o as typeof a;
      c.margins = c.margins.map((m, i) =>
        enabled.has(skaterKeys[i]!) ? m : 0,
      );
      for (const k of ["PM", "PIM"] as const)
        if (enabled.has(k)) c.margins.push(a[k] - b[k]);
      c.skaterScore = c.margins.reduce((v, m) => v + Math.sign(m), 0);
    }
  }
  return {
    model,
    sample,
    enabled,
    extra: prior?.extra,
    rules: goalieRules(enabled, minimum),
  };
}
type Market = ReturnType<typeof marketForYear>;
type Goalie = Extract<Line, { posGroup: "G" }>;
/** Unrounded expected wins above replacement, comparable across positions. */
export function nhlSeasonValue(
  row: DatabaseRecord,
  year: number,
  scope: "playerSeason" | "keeper" | "keeperTraining" = "playerSeason",
) {
  const GP = Number(row.GP ?? 0);
  if (GP === 0) return 0;
  const posGroup = String(row.posGroup);
  const weeks = nhlSeasonWeeks(year);
  if (
    !["F", "D", "G"].includes(posGroup) ||
    !Number.isSafeInteger(GP) ||
    GP < 0 ||
    GP > weeks * 4
  )
    throw Error("Invalid NHL rating scope");
  const fields = posGroup === "G" ? ["W", "TOI", "SA", "SV", "GA"] : skaterKeys;
  const stats = Object.fromEntries(
    fields.map((k) => {
      const n = Number(row[k]);
      if (row[k] == null || row[k] === "" || !Number.isFinite(n) || n < 0)
        throw Error("Missing or invalid NHL stat: " + k);
      return [k, n];
    }),
  );
  // The goalie simulation uses W / GP as a binomial probability.
  if (posGroup === "G" && (!Number.isInteger(stats.W) || stats.W! > GP))
    throw Error("Invalid NHL goalie wins");
  const player = {
    ...stats,
    GP,
    posGroup,
    playerId: String(row.playerId),
  } as Line;
  const { model, sample } = marketForYear(year);
  return value(
    evaluate(player, model, sample, true, weeks, scope),
    model.leverage,
  );
}

/** One scale for every position. Stored season ratings use the position curves
 * in player-period-grade.ts instead. Keeper prices use nhlSeasonValue. */
export function nhlSeasonRating(row: DatabaseRecord, year: number) {
  if (Number(row.GP ?? 0) === 0) return 0;
  return rating(nhlSeasonValue(row, year), seasonAnchor);
}

/** Integer outcomes around an expected count, with their probabilities. */
function around(count: number): [number, number][] {
  const low = Math.floor(count),
    high = count - low;
  return high
    ? [
        [low, 1 - high],
        [low + 1, high],
      ]
    : [[low, 1]];
}

/** How the rest of a goalie's team week is filled in.
 * - own: his starts replace that many of the team's starts. Replacement covers
 *   no more starts than the team normally plays, so extra good starts keep
 *   their value.
 * - half: half of the team's week, whatever he started. Published team days
 *   use it.
 * - none: a whole team week competes directly against each opponent. */
type Background = "own" | "half" | "none";

function goaliePeriod(p: Goalie, market: Market, background: Background) {
  const { sample, model } = market;
  const ref = model.G;
  let wins = 0,
    points = 0;
  for (const { home, t, o, skaterScore } of sample) {
    const starts = t.TOI / 60;
    const part =
      background === "none" || !t.qualified
        ? 0
        : background === "half"
          ? 0.5
          : Math.max(0, 1 - p.GP / starts);
    const partner = !part
      ? 0
      : background === "half"
        ? Math.max(1, Math.round(t.TOI / 120))
        : Math.max(0, Math.round(starts) - p.GP);
    const partnerWins =
      background === "half"
        ? ([[Math.round(part * t.W), 1]] as const)
        : around(part * t.W);
    function score(g: Goalie, n: number, w: number) {
      // Team volume comes from minutes, so round it back to appearances.
      const qualified = Math.round(partner + n) >= market.rules.minimum;
      if (!qualified || !o.qualified)
        return market.rules.count * (Number(qualified) - Number(o.qualified));
      const f = n / g.GP;
      const extra =
        market.rules.saves || market.rules.shutouts
          ? market.rules.saves * Math.sign(part * t.SV + f * g.SV - o.SV) +
            market.rules.shutouts *
              Math.sign(
                part * (t.SO ?? 0) +
                  f * (g.SO ?? (market.extra?.G.SO ?? 0) * g.GP) -
                  (o.SO ?? 0),
              )
          : 0;
      return (
        extra +
        market.rules.wins * Math.sign(w - o.W) +
        market.rules.gaa *
          Math.sign(
            o.GA * (part * t.TOI + f * g.TOI) -
              o.TOI * (part * t.GA + f * g.GA),
          ) +
        market.rules.svp *
          Math.sign(
            o.SA * (part * t.SV + f * g.SV) - o.SV * (part * t.SA + f * g.SA),
          )
      );
    }
    const win = (s: number) => Number(skaterScore + s >= (home ? 0 : 1));
    const count =
      background === "none"
        ? Math.round((ref.GP * 2) / policy.weeks)
        : background === "own" && t.qualified
          ? Math.min(p.GP, starts)
          : p.GP;
    const replacementWins = around((count * ref.W) / ref.GP);
    for (const [others, chance] of partnerWins) {
      const actual = score(p, p.GP, others + p.W);
      points += (chance * actual) / 2;
      wins += chance * win(actual);
      for (const [w, share] of replacementWins) {
        const expected = score(ref, count, others + w);
        points -= (chance * share * expected) / 2;
        wins -= chance * share * win(expected);
      }
    }
  }
  return (
    ((1 - policy.categoryShare) * wins +
      policy.categoryShare * model.leverage * points) /
    sample.length
  );
}

// Weight each category's marginal impact after the matchup simulation. Averaging
// across all category orders (Shapley values) shares joint matchup swings and
// keeps fractional weights out of the league's win and qualification rules.
const teamDayGoalieWeights = {
  wins: 0.75,
  gaa: 0.6,
  svp: 0.6,
  saves: 1,
  shutouts: 1,
} as const;

function teamDayGoalieValue(player: Goalie, market: Market) {
  const keys = (
    Object.keys(teamDayGoalieWeights) as (keyof typeof teamDayGoalieWeights)[]
  ).filter((key) => market.rules[key]);
  const n = keys.length;
  const factorial = [1, 1, 2, 6, 24, 120];
  const subsets = Array.from({ length: 1 << n }, (_, mask) => {
    const rules = { ...market.rules, count: 0 };
    keys.forEach((key, i) => {
      rules[key] = (mask >> i) & 1;
      rules.count += rules[key];
    });
    return {
      size: rules.count,
      value: mask ? goaliePeriod(player, { ...market, rules }, "half") : 0,
    };
  });
  let total = 0;
  keys.forEach((key, i) => {
    const bit = 1 << i;
    for (const [mask, subset] of subsets.entries()) {
      if (mask & bit) continue;
      const orders = factorial[subset.size]! * factorial[n - subset.size - 1]!;
      const marginal = subsets[mask | bit]!.value - subset.value;
      total += (teamDayGoalieWeights[key] * marginal * orders) / factorial[n]!;
    }
  });
  return total;
}

const teamDayRecovery = { G: 0.75, A: 0.5, P: 0.5, PPP: 0.25 };

// Compare each scoring surplus with the value it would have earned if credit
// continued linearly beyond a typical weekly margin. Keep the joint matchup
// simulation intact and restore only a fraction of the isolated shortfall.
function buildScoringCurves(market: Market) {
  const { sample, model } = market;
  return Object.entries(teamDayRecovery).flatMap(([key, share]) => {
    if (!market.enabled.has(key)) return [];
    const index = skaterKeys.findIndex((k) => k === key);
    const margin =
      sample.reduce((sum, row) => sum + Math.abs(row.margins[index]!), 0) /
      sample.length;
    if (!(margin > 0)) return [];
    function isolated(surplus: number) {
      const line = Array<number>(sample[0]!.margins.length).fill(0);
      line[index] = surplus;
      return value(skaterImpact(line, sample), model.leverage) / policy.weeks;
    }
    const slope = isolated(margin) / margin;
    return [{ index, margin, share, isolated, slope }];
  });
}

const scoringCurves = new WeakMap<
  Market,
  ReturnType<typeof buildScoringCurves>
>();

function teamDayScoringCredit(adjusted: number[], market: Market) {
  let curves = scoringCurves.get(market);
  if (!curves) {
    curves = buildScoringCurves(market);
    scoringCurves.set(market, curves);
  }
  let credit = 0;
  for (const { index, margin, share, isolated, slope } of curves) {
    const surplus = adjusted[index]!;
    if (surplus > margin)
      credit += share * Math.max(0, slope * surplus - isolated(surplus));
  }
  return credit;
}

export function periodValue(
  raw: Record<string, number>,
  forwards: number,
  defense: number,
  goalies: number,
  market: Market,
  // teamDayBase is the team day before its scoring credit and goalie weights.
  scope: "day" | "week" | "season" | "teamDayBase" | "teamDay" | "teamWeek",
  // Weeks a season scope was played over. The result is always reported as the
  // equivalent of a full season.
  seasonWeeks = policy.weeks,
) {
  const { sample, model } = market;
  let total = 0;
  if (forwards + defense) {
    const season = scope === "season";
    const weeks = season ? seasonWeeks : 1;
    const delta = skaterKeys.map((k, i) =>
      market.enabled.has(k)
        ? ((raw[k] ?? 0) - forwards * model.F[i]! - defense * model.D[i]!) /
          weeks
        : 0,
    );
    // Concentration can only be judged over a season or a whole lineup. One
    // game or week of hits is not a specialist's profile.
    const adjusted =
      scope === "day" || scope === "week"
        ? delta.map((v, i) => v * model.spotStarts.weights[i]!)
        : adjustForSpotStarts(
            delta,
            model.spotStarts,
            season ? "playerSeason" : "lineup",
          );
    for (const k of ["PM", "PIM"] as const)
      if (market.enabled.has(k) && market.extra)
        adjusted.push(
          ((raw[k] ?? 0) -
            forwards * market.extra.F[k] -
            defense * market.extra.D[k]) /
            weeks,
        );
    const impact = skaterImpact(adjusted, sample);
    total +=
      (value(impact, model.leverage) * (season ? policy.weeks : 1)) /
      policy.weeks;
    if (scope === "teamDay") total += teamDayScoringCredit(adjusted, market);
  }
  if (goalies || scope === "teamWeek") {
    const player: Goalie = {
      playerId: "block",
      posGroup: "G",
      GP: goalies,
      SO: raw.SO ?? 0,
      W: raw.W ?? 0,
      GA: raw.GA ?? 0,
      SA: raw.SA ?? 0,
      SV: raw.SV ?? 0,
      TOI: raw.TOI ?? 0,
    };
    total +=
      scope === "season"
        ? value(
            goalieImpact(
              player,
              { ...model.G, SO: (market.extra?.G.SO ?? 0) * model.G.GP },
              sample,
              market.rules,
              seasonWeeks,
            ),
            model.leverage,
          )
        : scope === "teamDay"
          ? teamDayGoalieValue(player, market)
          : goaliePeriod(
              player,
              market,
              scope === "teamWeek"
                ? "none"
                : scope === "teamDayBase"
                  ? "half"
                  : "own",
            );
  }
  return total;
}
