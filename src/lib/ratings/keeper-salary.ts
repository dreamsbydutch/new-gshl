import { relaunchAnnualSalary } from "./relaunch-salary-curve";
import { nhlSeasonValue, seasonAnchor } from "./fantasy-market";
import { nhlSeasonGames as length, rating } from "./nhl-fantasy-impact";

export const keeperVersion = "nhl-keeper-v5";
// Pool-wide goalie share used by Player Overall. Keeper outcomes below use
// goalieRealizedShare so workhorse #1 starters earn credit for occupying the
// single active GSHL goalie slot more often than backups and tandems.
export const goalieValueShare = 0.55;
export const keeperHorizonWeights = Object.freeze([0.75, 0.18, 0.07]);
type Position = "F" | "D" | "G";
type Stat =
  | "G"
  | "A"
  | "P"
  | "SOG"
  | "HIT"
  | "BLK"
  | "PPP"
  | "TOI"
  | "SA"
  | "GA"
  | "SV"
  | "W"
  | "GP";
export type KeeperLine = Partial<Record<Stat, number | null>> & {
  _id: string;
  playerId: string;
  year: number;
  seasonId: string;
  posGroup: Position;
  age?: string | number | null;
  nhlTeam?: string[] | null;
  GP: number;
  seasonRating?: number | null;
  overallRating?: number | null;
  salary?: number | null;
};
type Profile = {
  _id: string;
  isActive: boolean;
  posGroup: string;
  nhlPos?: string[] | null;
  birthday?: string | number | null;
  salary?: number | null;
  /** Contract Value and its rank, which set the salary. */
  overallRating?: number | null;
  overallRk?: number | null;
  /** Overall and its rank. See player-overall.ts. */
  currentRating?: number | null;
  currentRk?: number | null;
};
export type KeeperSource = {
  year: number;
  seasonId: string;
  players: Profile[];
  lines: KeeperLine[];
  games: Record<string, number>;
};
type Example = { f: number[]; pos: Position; year: number; target: number[] };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0),
  avg = (a: number[]) => sum(a) / a.length,
  clip = (a: number, l: number, h: number) => Math.min(h, Math.max(l, a)),
  dot = (a: number[], b: readonly number[]) => sum(a.map((x, i) => x * b[i]!));
const priorWeights = [1, 0.55, 0.55 ** 2, 0.55 ** 3, 0.55 ** 4];

export function gamesAvailable(
  teams: string[] | null | undefined,
  games: Record<string, number>,
  elapsed: number,
) {
  return teams?.length === 1 ? (games[teams[0]!] ?? elapsed) : elapsed;
}

// Workload predictors use season-equivalent games in both training and
// inference. Only actual samples are used for rate shrinkage below.
export function workload(h: KeeperLine[], elapsed: number) {
  const [r, ...prior] = h;
  if (!r) throw Error("Empty keeper history");
  const gp = Math.min(1, r.GP / elapsed);
  const pace = gp * length(r.year);
  return {
    gp,
    career: pace + sum(prior.map((x) => x.GP)),
    exposure:
      pace + sum(prior.map((x) => priorWeights[r.year - x.year]! * x.GP)),
  };
}

// Counts are pooled before calculating rates. Small samples borrow from
// the position prior, then the current rate borrows from the player's history.
function features(h: KeeperLine[], age: number, elapsed: number) {
  const r = h[0]!,
    y = r.year,
    pos = r.posGroup,
    goal = pos === "G",
    prev = h.slice(1),
    cap = goal ? 55 : 82;
  const at = (x: KeeperLine, k: Stat) => Number(x[k] ?? 0);
  const { gp, career, exposure } = workload(h, elapsed);
  const rates = (
    a: KeeperLine[],
    stat: Stat,
    den: Stat,
    priorRate: number,
    shrink: number,
  ) =>
    (sum(a.map((x) => priorWeights[y - x.year]! * at(x, stat))) +
      priorRate * shrink) /
    (sum(a.map((x) => priorWeights[y - x.year]! * at(x, den))) + shrink);
  const rate = (k: Stat, base: number, den: Stat = "GP", reg = 12) =>
    rates(h, k, den, base, reg);
  const curr = (k: Stat, base: number, den: Stat = "GP", reg = 12) =>
    rates([r], k, den, base, reg);
  const prevgp =
    sum(prev.map((x) => x.GP / length(x.year))) / Math.max(1, prev.length);
  const young = clip((26 - age) / 5, 0, 1),
    late = clip((age - 30) / 7, 0, 1.5);
  const ice = rate("TOI", goal ? 55 : pos === "D" ? 18 : 14);
  const f = [
    gp,
    prevgp,
    gp * gp,
    Math.min(1, career / (2 * cap)),
    ice,
    curr("TOI", ice) - ice,
    Math.min(1, exposure / cap),
  ];
  if (goal) {
    const sv = rate("SV", 0.908, "SA", 750);
    const wins = rate("W", 0.44);
    f.push(
      sv,
      wins,
      rate("GA", 0.05, "TOI", 800),
      curr("SV", sv, "SA", 600),
      (sv - 0.908) * gp,
      rate("SA", 0.5, "TOI", 600),
      wins * gp,
    );
  } else {
    const pts = rate("P", pos === "D" ? 0.3 : 0.45),
      shots = rate("SOG", 1.6),
      goals = rate("G", 0.16),
      pp = rate("PPP", 0.1);
    const recent = curr("P", pts),
      shoot = rate("G", 0.1, "SOG", 100);
    // Quadratic point terms capture generational forward ceilings, but on the
    // more right-skewed defense scoring distribution they over-extrapolate the
    // top tier. Keep defense scoring features linear.
    f.push(
      pts,
      ...(pos === "F" ? [pts ** 2] : []),
      shots,
      goals,
      pp,
      rate("HIT", 1),
      rate("BLK", 0.8),
      shoot,
      recent,
      ...(pos === "F" ? [recent ** 2] : []),
      curr("SOG", shots),
      curr("G", goals),
      curr("PPP", pp),
      recent * gp,
      rate("P", 0.03, "TOI", 250),
      curr("G", 0.1, "SOG", 120),
      Math.min(1, shots / 3) * pts,
    );
  }
  const sc = goal ? rate("SV", 0.908, "SA", 800) - 0.908 : rate("P", 0.4);
  f.push(
    age,
    (age - 27) ** 2,
    young,
    late,
    sc * young,
    sc * late,
    young * gp,
    late * gp,
    young * ice,
    late * ice,
    young * curr("P", 0),
    late * curr("P", 0),
  );
  return f;
}

// Standardized ridge regression with an unpenalized intercept. Only the
// small, positive definite feature cross-product is solved here.
function ridge(train: Example[], horizon: number) {
  if (train.length < 100) throw Error("Insufficient completed NHL history");
  const X = train.map((x) => x.f),
    Y = train.map((x) => x.target[horizon - 1]!),
    n = X[0]!.length,
    b = avg(Y),
    m = X[0]!.map((_, i) => avg(X.map((x) => x[i]!))),
    sd = m.map((v, i) => Math.sqrt(avg(X.map((x) => (x[i]! - v) ** 2))) || 1);
  const z = (x: number[]) => x.map((v, i) => (v - m[i]!) / sd[i]!),
    A = Array.from({ length: n }, () => Array<number>(n + 1).fill(0));
  for (let k = 0; k < X.length; k++) {
    const u = z(X[k]!);
    for (let i = 0; i < n; i++) {
      const row = A[i]!;
      for (let j = 0; j < n; j++) row[j] = row[j]! + u[i]! * u[j]!;
      row[n] = row[n]! + u[i]! * (Y[k]! - b);
    }
  }
  // Scale ridge regularization with sample size so the smaller goalie training
  // pool receives the same relative shrinkage as forwards and defensemen.
  const penalty = 0.025 * X.length;
  for (let i = 0; i < n; i++) A[i]![i] = A[i]![i]! + penalty;
  for (let i = 0; i < n; i++) {
    const pivotRow = A[i]!;
    const div = pivotRow[i]!;
    for (let j = i; j <= n; j++) pivotRow[j] = pivotRow[j]! / div;
    for (let k = 0; k < n; k++)
      if (k !== i) {
        const row = A[k]!;
        const w = row[i]!;
        for (let j = i; j <= n; j++) row[j] = row[j]! - w * pivotRow[j]!;
      }
  }
  const beta = A.map((a) => a[n]!);
  return (x: number[]) => b + dot(beta, z(x));
}

export function keeperValue(years: number[]) {
  if (years.length !== 3 || years.some((x) => !Number.isFinite(x)))
    throw Error("Three keeper forecasts required");
  return Math.max(0.9 * years[0]!, dot(years, keeperHorizonWeights));
}
const wings = ["C", "LW", "RW"];
export const positionMask = (positions: string[]) =>
  wings.reduce(
    (bits, k, i) => (positions.includes(k) ? bits | (1 << i) : bits),
    0,
  );

// Pick two slots at each forward position. A reachable state encodes the
// occupied C/LW/RW slots as three base-three digits. Utility is shared with D.
export function skaterStarts(forwards: number[], defense: number) {
  const states = new Set([0]);
  for (const bits of forwards) {
    for (const state of [...states])
      for (let i = 0; i < 3; i++) {
        const step = 3 ** i;
        if (bits & (1 << i) && Math.floor(state / step) % 3 < 2)
          states.add(state + step);
      }
  }
  let count = 0;
  for (const s of states)
    count = Math.max(
      count,
      (s % 3) + (Math.floor(s / 3) % 3) + Math.floor(s / 9),
    );
  return Math.min(forwards.length + defense, count + Math.min(3, defense) + 1);
}

type Forward = { bits: number; value: number };
export function forwardMarket(input: Forward[]) {
  const pool = input
    .filter((x) => x.bits)
    .sort((a, b) => b.value - a.value || a.bits - b.bits);
  const starters = pool.slice(0, 126),
    fringe = pool.slice(126);
  if (starters.length < 126) throw Error("Incomplete forward market");
  // The best 14 alternatives at each slot measure the quality of a pickup.
  // Multi-eligible players count once in the roster pool.
  const replacement = [1, 2, 4].map((bit) => {
    const available = fringe.filter((x) => x.bits & bit).slice(0, 14);
    if (available.length !== 14) throw Error("Missing replacement cohort");
    return avg(available.map((x) => x.value));
  });
  const mean = avg(replacement);
  const fill = Array<number>(8).fill(0),
    memo = new Map<string, number>();
  const capacity = (players: number[], d: number) => {
    const key = d + ":" + [...players].sort().join("");
    let size = memo.get(key);
    if (size === undefined) {
      size = skaterStarts(players, d);
      memo.set(key, size);
    }
    return size;
  };
  // Fixed common draws for all seven eligibility masks. No owner lineups.
  let seed = 321;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const trials = 12000;
  for (let n = 0; n < trials; n++) {
    const share = [0.4, 0.6, 0.8][n % 3]!,
      team = new Set<number>();
    while (team.size < 8) team.add(Math.floor(random() * starters.length));
    const a = [...team]
      .filter(() => random() < share)
      .map((i) => starters[i]!.bits);
    const d = Array.from({ length: 4 }).filter(() => random() < share).length;
    const base = capacity(a, d);
    for (let bits = 1; bits <= 7; bits++)
      fill[bits] = fill[bits]! + (capacity([...a, bits], d) - base) / trials;
  }
  return Array.from({ length: 8 }, (_, bits) => {
    const slots = [1, 2, 4].filter((bit) => bits & bit);
    if (!slots.length) return { scarcity: 0, flex: 0 };
    const best = Math.max(...slots.map((bit) => fill[bit]!));
    const ceiling =
      bits === 7 ? 0.07 : bits === 6 ? 0.03 : slots.length === 2 ? 0.05 : 0;
    return {
      scarcity: clip(
        (mean - Math.min(...slots.map((bit) => replacement[Math.log2(bit)]!))) /
          Math.max(mean, 0.1),
        -0.03,
        0.03,
      ),
      flex: clip((fill[bits]! - best) / best, 0, ceiling),
    };
  });
}

export function goalieRealizedShare(gp: number, year: number) {
  const workloadShare = clip(gp / (length(year) * 0.72), 0, 1);
  // Tandem goalies compete for the single slot on busy nights. Give
  // regular starters more of those starts as their role solidifies.
  return 0.35 + 0.5 * workloadShare ** 1.5;
}

export function outcome(row?: KeeperLine) {
  if (!row?.GP) return 0;
  // Score the raw line. Published season grades are scaled within a position,
  // so converting them back would distort values between positions.
  // Stat-line tuning must not reprice the historical keeper training set.
  const value = Math.max(0, nhlSeasonValue(row, row.year, "keeperTraining"));
  return row.posGroup === "G"
    ? goalieRealizedShare(row.GP, row.year) * value
    : value;
}

export function keeperBoard(source: KeeperSource) {
  const { year, seasonId, players, lines, games } = source;
  const teamGames = Object.values(games);
  if (
    !Number.isInteger(year) ||
    teamGames.length !== 32 ||
    teamGames.some((g) => !Number.isInteger(g) || g < 1 || g > 84)
  )
    throw Error("Invalid NHL schedule");
  const elapsed = avg(teamGames);
  const people = new Map(players.map((p) => [p._id, p]));
  if (people.size !== players.length) throw Error("Duplicate profile");
  const byPlayer = new Map<string, Map<number, KeeperLine>>();
  for (const r of lines) {
    if (
      !people.has(r.playerId) ||
      r.year > year ||
      !Number.isSafeInteger(r.GP) ||
      r.GP < 0 ||
      !["F", "D", "G"].includes(r.posGroup) ||
      (r.year === year && r.seasonId !== seasonId)
    )
      throw Error("Invalid NHL identity or scope");
    const seasons = byPlayer.get(r.playerId) ?? new Map<number, KeeperLine>();
    if (seasons.has(r.year)) throw Error("Duplicate NHL season");
    seasons.set(r.year, r);
    byPlayer.set(r.playerId, seasons);
  }
  // Each season is the target of up to three earlier seasons.
  const outcomes = new Map<KeeperLine, number>();
  const target = (row?: KeeperLine) => {
    if (!row) return 0;
    const known = outcomes.get(row) ?? outcome(row);
    outcomes.set(row, known);
    return known;
  };
  const examples: Example[] = [];
  const candidates = [];
  for (const p of players) {
    const seasons = byPlayer.get(p._id);
    const current = seasons?.get(year);
    const eligible = p.isActive || !!current;
    const history = (y: number) =>
      Array.from({ length: 5 }, (_, i) => seasons?.get(y - i)).filter(
        (r): r is KeeperLine => !!r?.GP,
      );
    for (const r of seasons?.values() ?? []) {
      if (r.year < 2014 || r.year >= year || !r.GP) continue;
      const data = history(r.year).filter((x) => x.posGroup === r.posGroup);
      examples.push({
        pos: r.posGroup,
        year: r.year,
        f: features(data, Number(r.age) || 27, length(r.year)),
        target: [1, 2, 3].map((t) =>
          r.year + t < year ? target(seasons?.get(r.year + t)) : 0,
        ),
      });
    }
    if (!eligible) continue;
    const rows = history(year),
      latest = rows[0];
    const pos = latest?.posGroup;
    const group = rows.filter((x) => x.posGroup === pos);
    const dated = group.find((r) => Number(r.age) > 0);
    const age = dated
      ? Number(dated.age) + year - dated.year
      : p.birthday
        ? year - new Date(p.birthday).getUTCFullYear()
        : 27;
    const played = current?.GP
      ? gamesAvailable(current.nhlTeam, games, elapsed)
      : 0;
    // No current appearance: retain evidence, discount each missed season.
    // Never fabricate a full season of zero production or an injury diagnosis.
    const absence =
      latest && !played
        ? Math.pow(0.5, year - latest.year - 1 + elapsed / 82)
        : 1;
    candidates.push({
      p,
      current,
      pos,
      bits: pos === "F" ? positionMask(p.nhlPos ?? []) : 0,
      absence,
      f: latest
        ? features(
            group,
            clip(age, 18, 45),
            played > 0 ? played : length(latest.year),
          )
        : null,
    });
  }
  const models = new Map(
    (["F", "D", "G"] as const).map((pos) => [
      pos,
      [1, 2, 3].map((t) =>
        ridge(
          examples.filter(
            (x) =>
              x.pos === pos &&
              x.year + t < year &&
              ![2020, 2021].includes(x.year + t),
          ),
          t,
        ),
      ),
    ]),
  );
  const base = candidates.map((c) => {
    const forecast = c.f
      ? models.get(c.pos!)!.map((p) => p(c.f!) * c.absence)
      : [0, 0, 0];
    return { ...c, forecast, value: keeperValue(forecast) };
  });
  const market = forwardMarket(base.filter((x) => x.pos === "F"));
  const board = base
    .map(({ p, current, pos, bits, forecast, f }) => {
      const { scarcity, flex } = market[bits]!;
      const years = forecast.map(
        (v, i) => v + Math.max(0, v) * (scarcity + flex * [1, 0.75, 0.55][i]!),
      );
      const value = keeperValue(years);
      return {
        playerId: p._id,
        pos,
        years,
        scarcity,
        flex,
        value,
        overallRating: f ? rating(value, seasonAnchor) : null,
        lineId: current?._id,
      };
    })
    .sort(
      (a, b) =>
        (b.overallRating ?? -1) - (a.overallRating ?? -1) ||
        a.playerId.localeCompare(b.playerId),
    );
  let rank = 0;
  return board.map((r, i) => {
    if (!i || board[i - 1]!.overallRating !== r.overallRating) rank = i + 1;
    return {
      ...r,
      overallRk: r.overallRating === null ? null : rank,
      salary:
        r.overallRating === null || r.value <= 0
          ? 1000000
          : relaunchAnnualSalary(rank),
    };
  });
}
