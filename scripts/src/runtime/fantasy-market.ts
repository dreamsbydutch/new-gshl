import historical from "./historical-category-margins.json";
import reference from "./fantasy-market-reference.json";
import {
  adjustForSpotStarts,
  contexts,
  goalieImpact,
  goalieRules,
  evaluate,
  policy,
  rating,
  skaterImpact,
  skaterKeys,
  value,
  type Game,
  type Line,
  type Side,
} from "./nhl-fantasy-impact";
import type { DatabaseRecord } from "../integrations/data/records";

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
    year: row[0],
    margin: row[1],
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
  const enabled = new Set(categories ?? [...skaterKeys, "W", "GAA", "SVP"]);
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
        margin: row[0],
        home: side(1),
        away: side(1 + historical.keys.length),
      };
    });
    sample = contexts(sides);
    for (const c of sample) {
      const a = c.t as Side & { PM: number; PIM: number },
        b = c.o as typeof a;
      c.margins = c.margins.map((m, i) => (enabled.has(skaterKeys[i]) ? m : 0));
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
export function nhlSeasonRating(row: DatabaseRecord, year: number) {
  const GP = Number(row.GP ?? 0);
  if (GP === 0) return 0;
  const posGroup = String(row.posGroup);
  if (
    !["F", "D", "G"].includes(posGroup) ||
    !Number.isSafeInteger(GP) ||
    GP < 0 ||
    GP > 104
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
  const player = {
    ...stats,
    GP,
    posGroup,
    playerId: String(row.playerId),
  } as Line;
  const { model, sample } = marketForYear(year);
  return rating(
    value(evaluate(player, model, sample), model.leverage),
    seasonAnchor,
  );
}

// A day or week has known appearances and wins. Pool them with a background
// partner, then compare with the same number of replacement appearances.
// A whole team week instead competes directly against each opponent.
function goaliePeriod(p: Goalie, market: Market, whole: boolean) {
  const { sample, model } = market;
  const ref = model.G;
  let wins = 0,
    points = 0;
  for (const { home, t, o, skaterScore } of sample) {
    const part = whole || !t.qualified ? 0 : 0.5;
    const partner = part ? Math.max(1, Math.round(t.TOI / 120)) : 0;
    function score(g: Goalie, n: number, w: number) {
      const qualified = partner + n >= market.rules.minimum;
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
        market.rules.wins * Math.sign(Math.round(part * t.W) + w - o.W) +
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
    const actual = score(p, p.GP, p.W);
    const win = (s: number) => Number(skaterScore + s >= (home ? 0 : 1));
    const count = whole ? Math.round((ref.GP * 2) / policy.weeks) : p.GP;
    const expected = (count * ref.W) / ref.GP;
    const low = Math.floor(expected),
      frac = expected - low;
    const a = score(ref, count, low),
      b = score(ref, count, low + 1);
    points += (actual - (1 - frac) * a - frac * b) / 2;
    wins += win(actual) - (1 - frac) * win(a) - frac * win(b);
  }
  return (
    ((1 - policy.categoryShare) * wins +
      policy.categoryShare * model.leverage * points) /
    sample.length
  );
}

export function periodValue(
  raw: Record<string, number>,
  forwards: number,
  defense: number,
  goalies: number,
  market: Market,
  scope: "day" | "week" | "season" | "teamWeek",
) {
  const { sample, model } = market;
  let total = 0;
  if (forwards + defense) {
    const weeks = scope === "season" ? policy.weeks : 1;
    const delta = skaterKeys.map((k, i) =>
      market.enabled.has(k)
        ? ((raw[k] ?? 0) - forwards * model.F[i] - defense * model.D[i]) / weeks
        : 0,
    );
    const adjusted = adjustForSpotStarts(delta, model.spotStarts);
    for (const k of ["PM", "PIM"] as const)
      if (market.enabled.has(k) && market.extra)
        adjusted.push(
          ((raw[k] ?? 0) -
            forwards * market.extra.F[k] -
            defense * market.extra.D[k]) /
            weeks,
        );
    const impact = skaterImpact(adjusted, sample);
    total += (value(impact, model.leverage) * weeks) / policy.weeks;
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
            ),
            model.leverage,
          )
        : goaliePeriod(player, market, scope === "teamWeek");
  }
  return total;
}
