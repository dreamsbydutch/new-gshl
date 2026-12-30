import frozen from "./team-week-reference.json";
import reference from "./team-grade-reference.json";

type Stats = Record<string, number>;
export type TeamWeek = {
  year: number;
  start: string;
  exposure: number;
  format: number;
  cats: string[];
  q: boolean;
  stats: Stats;
};
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const round = (x: number) => Number(x.toFixed(2));
const weight = (key: string) => (reference.week.goalie as Stats)[key] ?? 1;
const recovery: Stats = Object.fromEntries(
  ["G", "A", "P", "PPP"].map((k, i) => [k, reference.week.recovery[i]!]),
);
const goalie = new Set(["W", "SVP", "GAA", "SO", "SV"]);
const weighted = (cats: string[], fn: (k: string) => number) =>
  mean(cats.map((k) => weight(k) * fn(k))) / mean(cats.map(weight));

/** Fit each opponent season separately. Exclude the target scoring period
 * so the actual opponent never enters the grade. */
export function teamWeekScorer(history: readonly TeamWeek[]) {
  const seasons = new Map<number, TeamWeek[]>();
  for (const t of history) {
    if (t.year > 2026 || !(t.exposure > 0))
      throw Error("Invalid frozen regular-season reference");
    if (!seasons.has(t.year)) seasons.set(t.year, []);
    seasons.get(t.year)!.push(t);
  }
  const curves = new Map<string, (value: number) => number>();
  return (r: TeamWeek) => {
    const pools = [...seasons.values()]
      .filter((a) => a[0]!.format === r.format)
      .map((a) => a.filter((t) => t.start !== r.start));
    if (!pools.length || pools.some((a) => !a.length) || !(r.exposure > 0))
      throw Error("Incomplete weekly reference");
    const scale = (t: TeamWeek, k: string) =>
      Math.round(
        0.25 * t.stats[k]! + 0.75 * ((t.stats[k]! * r.exposure) / t.exposure),
      );
    const shares: Stats = {};
    const share = weighted(r.cats, (k) => {
      const s = r.stats;
      const value = mean(
        pools.map((a) =>
          mean(
            a.map((t) => {
              if (goalie.has(k) && (!r.q || !t.q))
                return (1 + Number(r.q) - Number(t.q)) / 2;
              const o = t.stats;
              const diff =
                k === "GAA"
                  ? o.GA! * s.TOI! - s.GA! * o.TOI!
                  : k === "SVP"
                    ? s.SV! * o.SA! - o.SV! * s.SA!
                    : s[k]! - scale(t, k);
              return (1 + Math.sign(diff)) / 2;
            }),
          ),
        ),
      );
      shares[k] = value;
      return value;
    });
    let x = share * (r.cats.length - 1.45);
    for (const k of Object.keys(recovery).filter((k) => r.cats.includes(k))) {
      const id = [r.start, r.format, r.exposure, k].join("|");
      if (!curves.has(id)) {
        const freq = new Map<number, number>();
        for (const a of pools)
          for (const t of a) {
            const v = scale(t, k);
            freq.set(v, (freq.get(v) ?? 0) + 1 / a.length / pools.length);
          }
        const points = [...freq].sort(([a], [b]) => a - b);
        let c = 0,
          margin = 0,
          med: number | undefined;
        for (const [v, w] of points) {
          c += w;
          if (c >= 0.5 && med === undefined) med = v;
          for (const [u, f] of points) margin += w * f * Math.abs(v - u);
        }
        const mid = med!;
        const score = (n: number) =>
          points.reduce((s, [u, f]) => s + (f * (1 + Math.sign(n - u))) / 2, 0);
        const center = score(mid),
          edge = mid + margin;
        const slope =
          (score(Math.floor(edge)) * (1 - edge + Math.floor(edge)) +
            score(Math.ceil(edge)) * (edge - Math.floor(edge)) -
            center) /
          margin;
        curves.set(id, (n) =>
          n > edge ? Math.max(0, center + slope * (n - mid) - score(n)) : 0,
        );
      }
      x += curves.get(id)!(r.stats[k]!) * recovery[k]!;
    }
    x /= r.cats.length - 1.45;
    const { formats, prof, target, knots } = reference.week;
    const f = formats[String(r.format) as keyof typeof formats],
      p = prof.find((t) => t.year === r.year) ?? f;
    const center = (f.c + p.c) / 2,
      width = (f.w + p.w) / 2,
      d = x - center;
    const adjustment = Math.min(d, width) * (target.w / width - 1);
    const taper = Math.max(0, Math.min(1, 2 - d / width));
    const impact =
      taper === 1
        ? target.c + d + adjustment
        : x + (target.c - center + adjustment) * taper;
    if (!Number.isFinite(impact)) throw Error("Invalid weekly inputs");
    const j = knots.findIndex((v) => v > impact);
    const grade = round(
      j < 0
        ? 99 + (4 * (impact - knots[99]!)) / (knots[99]! - knots[95]!)
        : j === 0
          ? 0
          : j - 1 + (impact - knots[j - 1]!) / (knots[j]! - knots[j - 1]!),
    );
    return { impact, grade, shares };
  };
}

// Monotone cubic interpolation with a blended, uncapped upper slope.
function curve(k: number[], v: number) {
  const x = Array.from({ length: 20 }, (_, i) => k[5 * i]!);
  const h = x.slice(1).map((a, i) => a - x[i]!),
    d = h.map((a) => 5 / a);
  const m = x.map((_, i) => {
    if (!i) return d[0]!;
    if (i === 19) return (4 / (k[99]! - k[95]!) + 5 / (k[95]! - k[90]!)) / 2;
    const a = 2 * h[i]! + h[i - 1]!,
      b = h[i]! + 2 * h[i - 1]!;
    return (a + b) / (a / d[i - 1]! + b / d[i]!);
  });
  if (v <= x[0]!) return 0;
  const j = x.findIndex((t) => t > v);
  if (j < 0) return 95 + (v - x[19]!) * m[19]!;
  const i = j - 1,
    u = (v - x[i]!) / h[i]!;
  return (
    5 * i +
    5 * u * u * (3 - 2 * u) +
    h[i]! * u * (1 - u) * ((1 - u) * m[i]! - u * m[j]!)
  );
}

// Expose the same aggregate component for offline calibration comparisons.
export function teamSeasonAggregate(
  format: number,
  values: Stats,
  playoffs: boolean,
) {
  const ref = playoffs ? reference.playoffs : reference.regular;
  const pool = ref.reference.filter((t) => t.format === format);
  if (!pool.length) throw Error("Unknown season format");
  const years = new Set(pool.map((t) => t.y));
  const weights = pool.map((t) =>
    playoffs
      ? 1 / pool.length
      : 1 / years.size / pool.filter((u) => u.y === t.y).length,
  );
  return weighted(Object.keys(pool[0]!.val), (k) => {
    const v = values[k]!;
    if (!Number.isFinite(v)) throw Error("Invalid season category " + k);
    const a = pool.map((t) => (t.val as Partial<Stats>)[k]!);
    const score = (x: number) =>
      a.reduce((s, u, i) => s + (weights[i]! * (1 + Math.sign(x - u))) / 2, 0);
    const q = score(v);
    if (playoffs || !recovery[k]) return q;
    const points = [...new Set(a)]
      .sort((x, y) => x - y)
      .map((x) => [x, score(x)] as const);
    const interpolate = (x: number, i: 0 | 1) => {
      const j = points.findIndex((t) => t[i] >= x);
      if (j < 0) return points.at(-1)![1 - i]!;
      if (!j) return points[0]![1 - i]!;
      const lo = points[j - 1]!,
        hi = points[j]!;
      return (
        lo[1 - i]! + ((hi[1 - i]! - lo[1 - i]!) * (x - lo[i])) / (hi[i] - lo[i])
      );
    };
    const med = interpolate(0.5, 1);
    const margin = a.reduce(
      (s, x, i) =>
        s +
        weights[i]! *
          a.reduce((b, y, j) => b + weights[j]! * Math.abs(x - y), 0),
      0,
    );
    const slope = (interpolate(med + margin, 0) - 0.5) / margin;
    return (
      q +
      (v > med + margin
        ? recovery[k]! * Math.max(0, 0.5 + slope * (v - med) - q)
        : 0)
    );
  });
}

export function teamSeasonGrade(
  format: number,
  values: Stats,
  impacts: number[],
  playoffs: boolean,
) {
  const n = impacts.length;
  if (!n) return null;
  if (playoffs && n > 3) throw Error("Invalid championship duration");
  const ref = playoffs ? reference.playoffs : reference.regular;
  const aggregate = teamSeasonAggregate(format, values, playoffs);
  const z =
    (0.75 * (mean(impacts) - ref.weeklyMean)) / ref.weeklySD +
    (0.25 * (aggregate - ref.aggregateMean)) / ref.aggregateSD;
  if (!Number.isFinite(z)) throw Error("Invalid season inputs");
  const raw = round(
    curve(ref.scale, z * (playoffs ? [0.7, 0.85, 1][n - 1]! : 1)),
  );
  return playoffs
    ? raw
    : round(50 + ((raw - 50) * n) / (n + 2 * Math.max(0, (6 - n) / 5)));
}

export function frozenTeamWeekScorer() {
  return teamWeekScorer(
    frozen.history.map(([year, start, exposure, format, q, ...values]) => ({
      year: Number(year),
      start: String(start),
      exposure: Number(exposure),
      format: Number(format),
      q: Boolean(q),
      cats: [],
      stats: Object.fromEntries(
        frozen.keys.map((key, i) => [key, Number(values[i])]),
      ),
    })),
  );
}
