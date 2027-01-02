import nationalTeams from "../../data/international-national-teams.json";
import experience from "../../data/international-experience.json";
import type { HockeySides } from "../../types/hockey-ratings";
import {
  AVERAGE_HOCKEY_RATING,
  OPEN_ROSTER_SPOT_RATING,
} from "../domain/hockey-ratings";

// 2026 archive snapshot keyed by NHL ID via linked intlPlayers. Use the
// latest national roster, preferring senior teams within a year and ignoring
// Team Europe and Team North America. Never overwrite the player's birthplace.
const represented = new Map<number, string>();
for (const [team, ids] of Object.entries(nationalTeams)) {
  for (const id of ids) represented.set(id, team);
}
// Additional national-team appearances outside the two imported competitions.
const otherAppearances = new Map<number, string>([
  [8477444, "Sweden"], // Burakovsky, 2024 Worlds https://www.iihf.com/player/29637/902
  [8479345, "Canada"], // Chychrun https://www.hockeycanada.ca/en-ca/team-canada/men/under-18/2015-16/world-championship/stats/team-rosters/392
  [8482705, "Canada"], // Sillinger https://www.hockeycanada.ca/en-ca/team-canada/men/national/2021-22
  [8477573, "Australia"], // Walker https://www.abc.net.au/news/2014-07-26/capitals-ink-trail-blazing-aussie-walker/5626176
]);

export function projectedCountry(
  id: number,
  hockeyNationality?: string | null,
  provisional = false,
) {
  const team = represented.get(id) ?? otherAppearances.get(id);
  const audited = rosterCountry(hockeyNationality);
  return {
    country: audited ?? team ?? null,
    estimatedCountry: Boolean(audited && provisional),
  };
}

// Best-on-Best participation is descriptive only, never a selection input.
const best: Record<number, number> = experience.best;

export interface Candidate {
  country?: string;
  nhlPlayerId?: number;
  estimatedCountry?: boolean;
  id: string;
  playerName: string;
  nhlTeam: string[];
  position: string;
  positions: string[];
  hand?: string | null;
  /** Hockey Talent. Picks the rosters, sets the lines and rates the teams. */
  rating: number;
  sides?: HockeySides | null;
}

const countries: Record<string, string> = {
  CAN: "Canada",
  USA: "USA",
  SWE: "Sweden",
  FIN: "Finland",
  CZE: "Czechia",
  RUS: "Russia",
  SVK: "Slovakia",
  DEU: "Germany",
  CHE: "Switzerland",
  LVA: "Latvia",
  LTU: "Lithuania",
  DNK: "Denmark",
  NOR: "Norway",
  AUT: "Austria",
  BLR: "Belarus",
  SVN: "Slovenia",
  FRA: "France",
  GBR: "Great Britain",
  KAZ: "Kazakhstan",
  UKR: "Ukraine",
  POL: "Poland",
  ITA: "Italy",
  AUS: "Australia",
  NLD: "Netherlands",
  EST: "Estonia",
  JPN: "Japan",
};
export function rosterCountry(country?: string | null) {
  const code = country?.trim().toUpperCase();
  if (!code) return null;
  const aliases: Record<string, string> = {
    CA: "CAN",
    US: "USA",
    SE: "SWE",
    FI: "FIN",
    CZ: "CZE",
    RU: "RUS",
    SK: "SVK",
    DE: "DEU",
    GER: "DEU",
    CH: "CHE",
    SUI: "CHE",
    LV: "LVA",
    LAT: "LVA",
    DEN: "DNK",
    DK: "DNK",
    SLO: "SVN",
    NO: "NOR",
    AT: "AUT",
  };
  return countries[aliases[code] ?? code] ?? code;
}

const marnerId = 8478483;
function centre(p: Candidate) {
  return p.nhlPlayerId !== marnerId && p.positions.includes("C");
}
function pureCentre(p: Candidate) {
  return (
    centre(p) &&
    !p.positions.some((pos) => ["LW", "RW", "L", "R", "W"].includes(pos))
  );
}
function fits(p: Candidate, slot: string) {
  if (p.nhlPlayerId === marnerId) return slot === "RW";
  if (p.position === "D") {
    if (p.positions.some((pos) => pos === "LD" || pos === "RD"))
      return p.positions.includes(slot);
    return p.hand === slot[0];
  }
  if (pureCentre(p) && slot !== "C") return p.hand === slot[0];
  return (
    p.positions.includes(slot) ||
    (slot !== "C" && p.positions.includes(slot[0]!))
  );
}

// Keep each side in selection order while minimizing off-side assignments.
function assign(
  players: Candidate[],
  slots: string[],
  depth: number,
  costFor?: (
    player: Candidate,
    slot: string,
    rank: number,
    line: number,
  ) => number,
) {
  const cache = new Map<string, { cost: number; choices: number[] }>();
  function place(counts: number[]): { cost: number; choices: number[] } {
    const index = counts.reduce((a, b) => a + b, 0);
    const player = players[index];
    if (!player) return { cost: 0, choices: [] };
    const key = counts.join(",");
    const saved = cache.get(key);
    if (saved) return saved;
    let best = { cost: Infinity, choices: [] as number[] };
    slots.forEach((slot, i) => {
      if (player.nhlPlayerId === marnerId && slot !== "RW") return;
      if (counts[i]! >= depth) return;
      const line = counts[i]!;
      const penalty = costFor?.(player, slot, index, line);
      if (penalty === Infinity) return;
      const next = place(counts.map((n, j) => n + Number(j === i)));
      const sidePenalty = fits(player, slot)
        ? 0
        : (pureCentre(player) ? 100 : 1000) + players.length - index;
      const cost = next.cost + (penalty ?? sidePenalty + line);
      if (cost < best.cost) best = { cost, choices: [i, ...next.choices] };
    });
    cache.set(key, best);
    return best;
  }
  const { choices } = place(slots.map(() => 0));
  return slots.map((slot, i) => ({
    slot,
    players: players
      .filter((_, j) => choices[j] === i)
      .map((p) => ({ ...p, adjusted: !fits(p, slot) })),
  }));
}

// Compare complete lines in talent order. Moving up a line is worth more
// than playing centre, but within a line favour the strongest centre.
// Costs use rank so the tradeoffs are independent of the team's talent scale.
function forwardCost(p: Candidate, slot: string, rank: number, line: number) {
  const strength = 12 - rank;
  if (slot === "C" && !centre(p)) return Infinity;
  const depth = line * strength;
  const buriedStar = rank < 4 && line >= 2 ? 40 : 0;
  // Prefer natural centres over dual-eligible wingers at similar talent.
  // A centre can switch wings more readily than a specialist winger.
  let fit: number;
  if (slot === "C") fit = (pureCentre(p) ? 0 : 1.5) - 0.55 * strength;
  else if (pureCentre(p)) fit = fits(p, slot) ? 2 : 6;
  else fit = fits(p, slot) ? 0 : 12;
  return depth + buriedStar + fit;
}

function forwardLines(players: Candidate[]) {
  const eligible = players.filter(centre);
  if (players.length === 12 && eligible.length > 4) {
    // A clear talent leader should anchor the first line even with wing eligibility.
    const spread = players[0]!.rating - players[11]!.rating;
    const lead = eligible[0]!.rating - eligible[1]!.rating;
    const anchor = spread ? (12 * lead) / spread : 0;
    return assign(
      players,
      ["LW", "C", "RW"],
      4,
      (p, slot, rank, line) =>
        forwardCost(p, slot, rank, line) -
        (slot === "C" && p === eligible[0] ? anchor : 0),
    );
  }
  const centres = players.filter(pureCentre).slice(0, 4);
  // Dual-eligible wingers only move inside when the wing slots are full.
  const needed = Math.max(0, players.length - 8 - centres.length);
  const fill = players
    .filter((p) => centre(p) && !pureCentre(p))
    .slice(0, needed);
  const emergency = players
    .filter((p) => !centre(p) && p.nhlPlayerId !== marnerId)
    .reverse()
    .slice(0, needed - fill.length)
    .reverse();
  const middle = [...selectionOrder([...centres, ...fill]), ...emergency].map(
    (p) => ({
      ...p,
      adjusted: !centre(p),
    }),
  );
  const sides = assign(
    players.filter((p) => !middle.some((c) => c.id === p.id)),
    ["LW", "RW"],
    4,
  );
  return [sides[0]!, { slot: "C", players: middle }, sides[1]!];
}

function selectionOrder(pool: readonly Candidate[]) {
  return pool
    .filter((p) => Number.isFinite(p.rating))
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        a.playerName.localeCompare(b.playerName) ||
        a.id.localeCompare(b.id),
    );
}

function extraSkater(player?: Candidate) {
  if (!player) return undefined;
  const defence = player.position === "D";
  const left = defence ? "LD" : "LW";
  const right = defence ? "RD" : "RW";
  const preferred = player.hand === "R" ? right : left;
  const slot =
    !defence && pureCentre(player)
      ? "C"
      : ([preferred, left, right].find((side) => fits(player, side)) ??
        preferred);
  return { ...player, slot };
}

const rosterSize = { F: 13, D: 7, G: 3 } as const;
export const rosterLevels = ["A", "B", "C", "D"] as const;
const depthCountries = new Set([
  "Canada",
  "USA",
  "Sweden",
  "Finland",
  "Russia",
]);

export function toggleRosterLevel(selected: readonly string[], level: string) {
  if (!selected.includes(level)) {
    const next = [...selected, level];
    return next.length === rosterLevels.length ? [] : next;
  }
  return selected.filter((value) => value !== level);
}

const requiredPkForwards = 4;
const requiredPkDefenders = 4;

function hasPk(p: Candidate) {
  return p.sides?.penaltyKill != null;
}

function pkCallupScore(p: Candidate) {
  const pk = p.sides?.penaltyKill ?? AVERAGE_HOCKEY_RATING;
  return p.rating + 0.15 * (pk - AVERAGE_HOCKEY_RATING);
}

function defScore(p: Candidate) {
  const def = p.sides?.defense ?? AVERAGE_HOCKEY_RATING;
  const pk = p.sides?.penaltyKill;
  return def + (pk != null ? 0.35 * (pk - AVERAGE_HOCKEY_RATING) : 0);
}

function offScore(p: Candidate) {
  const off = p.sides?.offense ?? AVERAGE_HOCKEY_RATING;
  const pp = p.sides?.powerPlay;
  return off + (pp != null ? 0.25 * (pp - AVERAGE_HOCKEY_RATING) : 0);
}

function defBias(p: Candidate) {
  return defScore(p) - 0.5 * offScore(p);
}

function wingFitPenalty(p: Candidate, slot: "LW" | "RW") {
  if (p.nhlPlayerId === marnerId && slot !== "RW") return 10000;
  if (fits(p, slot)) return 0;
  return pureCentre(p) ? 7 : 28;
}

function optimizeBottomSix(
  lines: { slot: string; players: (Candidate & { adjusted?: boolean })[] }[],
): {
  lines: { slot: string; players: (Candidate & { adjusted?: boolean })[] }[];
  shutdownLine?: 2 | 3;
} {
  const lw = lines[0]!.players;
  const c = lines[1]!.players;
  const rw = lines[2]!.players;
  if (lw.length < 4 || c.length < 4 || rw.length < 4) return { lines };
  const all = [...lw, ...c, ...rw];
  if (!all.some((p) => p.sides != null)) return { lines };

  const nextLw = [...lw];
  const nextRw = [...rw];

  // Pick Line 3 or Line 4 as the shutdown line based on which bottom-six centre
  // has the stronger defensive profile.
  const c3 = c[2]!;
  const c4 = c[3]!;
  const shutdownLine: 2 | 3 = defBias(c3) >= defBias(c4) ? 2 : 3;
  const otherBottom: 2 | 3 = shutdownLine === 2 ? 3 : 2;

  const tag = (p: Candidate, slot: "LW" | "RW") => ({
    ...p,
    adjusted: !fits(p, slot),
  });

  // If a Line 2 winger is defensively skewed and a bottom-six winger on the same
  // side has a nearly identical overall rating (within 2 pts) with much stronger
  // offense, swap them before optimizing the bottom six so the defensive winger
  // can anchor the shutdown line.
  for (const [col, slot] of [
    [nextLw, "LW"],
    [nextRw, "RW"],
  ] as const) {
    const topW = col[1]!;
    let bestSwapIdx: 2 | 3 | null = null;
    let bestGain = 7;
    for (const idx of [2, 3] as const) {
      const botW = col[idx]!;
      if (Math.abs(topW.rating - botW.rating) > 2) continue;
      if (
        wingFitPenalty(botW, slot) + wingFitPenalty(topW, slot) >
        wingFitPenalty(topW, slot) + wingFitPenalty(botW, slot)
      )
        continue;
      const gain =
        offScore(botW) + defScore(topW) - (offScore(topW) + defScore(botW));
      if (gain > bestGain) {
        bestGain = gain;
        bestSwapIdx = idx;
      }
    }
    if (bestSwapIdx !== null) {
      const botW = col[bestSwapIdx]!;
      col[1] = tag(botW, slot);
      col[bestSwapIdx] = tag(topW, slot);
    }
  }

  // Optimize the 4 bottom-six wingers across (shutdownLW, shutdownRW, otherLW, otherRW)
  // to maximize defensive cohesion on the shutdown line while respecting wing fit.
  const bottomWingers = [
    nextLw[2]!,
    nextRw[2]!,
    nextLw[3]!,
    nextRw[3]!,
  ];
  const perms: [number, number, number, number][] = [
    [0, 1, 2, 3],
    [0, 1, 3, 2],
    [0, 2, 1, 3],
    [0, 2, 3, 1],
    [0, 3, 1, 2],
    [0, 3, 2, 1],
    [1, 0, 2, 3],
    [1, 0, 3, 2],
    [1, 2, 0, 3],
    [1, 2, 3, 0],
    [1, 3, 0, 2],
    [1, 3, 2, 0],
    [2, 0, 1, 3],
    [2, 0, 3, 1],
    [2, 1, 0, 3],
    [2, 1, 3, 0],
    [2, 3, 0, 1],
    [2, 3, 1, 0],
    [3, 0, 1, 2],
    [3, 0, 2, 1],
    [3, 1, 0, 2],
    [3, 1, 2, 0],
    [3, 2, 0, 1],
    [3, 2, 1, 0],
  ];
  let bestPerm = perms[0]!;
  let bestScore = -Infinity;
  for (const perm of perms) {
    const sLw = bottomWingers[perm[0]]!;
    const sRw = bottomWingers[perm[1]]!;
    const oLw = bottomWingers[perm[2]]!;
    const oRw = bottomWingers[perm[3]]!;
    const fitCost =
      wingFitPenalty(sLw, "LW") +
      wingFitPenalty(sRw, "RW") +
      wingFitPenalty(oLw, "LW") +
      wingFitPenalty(oRw, "RW");
    const line3RatingBonus =
      shutdownLine === 2
        ? 0.2 * (sLw.rating + sRw.rating)
        : 0.2 * (oLw.rating + oRw.rating);
    const score =
      defScore(sLw) +
      defScore(sRw) +
      0.35 * (offScore(oLw) + offScore(oRw)) +
      line3RatingBonus -
      fitCost;
    if (score > bestScore) {
      bestScore = score;
      bestPerm = perm;
    }
  }
  nextLw[shutdownLine] = tag(bottomWingers[bestPerm[0]]!, "LW");
  nextRw[shutdownLine] = tag(bottomWingers[bestPerm[1]]!, "RW");
  nextLw[otherBottom] = tag(bottomWingers[bestPerm[2]]!, "LW");
  nextRw[otherBottom] = tag(bottomWingers[bestPerm[3]]!, "RW");

  return {
    lines: [
      { slot: "LW", players: nextLw },
      { slot: "C", players: c },
      { slot: "RW", players: nextRw },
    ],
    shutdownLine,
  };
}

function pickSkatersWithPk(
  remaining: Candidate[],
  count: number,
  requiredPk: number,
) {
  const top = remaining.slice(0, count);
  if (top.length < count) return top;
  const pkInTop = top.filter(hasPk).length;
  if (pkInTop >= requiredPk) return top;
  const outsidePk = remaining
    .slice(count)
    .filter(hasPk)
    .sort(
      (a, b) =>
        pkCallupScore(b) - pkCallupScore(a) ||
        b.rating - a.rating ||
        a.playerName.localeCompare(b.playerName),
    );
  const need = Math.min(requiredPk - pkInTop, outsidePk.length);
  if (!need) return top;
  const replacements = outsidePk.slice(0, need);
  const dropped = new Set(
    [...top]
      .reverse()
      .filter((p) => !hasPk(p))
      .slice(0, need)
      .map((p) => p.id),
  );
  return selectionOrder([
    ...top.filter((p) => !dropped.has(p.id)),
    ...replacements,
  ]);
}

function selectRosters(pool: readonly Candidate[], includeDepth: boolean) {
  const sorted = selectionOrder(pool);
  const remainingF = sorted.filter((p) => p.position === "F");
  const remainingD = sorted.filter((p) => p.position === "D");
  const allG = sorted.filter((p) => p.position === "G");
  const pickedF = new Set<string>();
  const pickedD = new Set<string>();
  return rosterLevels.slice(0, includeDepth ? 4 : 2).map((name, tier) => {
    const availF = remainingF.filter((p) => !pickedF.has(p.id));
    const f = pickSkatersWithPk(availF, rosterSize.F, requiredPkForwards);
    for (const p of f) pickedF.add(p.id);
    const availD = remainingD.filter((p) => !pickedD.has(p.id));
    const d = pickSkatersWithPk(availD, rosterSize.D, requiredPkDefenders);
    for (const p of d) pickedD.add(p.id);
    const g = allG.slice(rosterSize.G * tier, rosterSize.G * (tier + 1));
    const members = [...f, ...d, ...g];
    // Average over every spot, filling open spots with the non-NHL baseline so
    // a short roster cannot beat a full one.
    const average = (players: Candidate[], spots: number) =>
      (players.reduce((total, p) => total + p.rating, 0) +
        (spots - players.length) * OPEN_ROSTER_SPOT_RATING) /
      spots;
    return {
      name,
      f,
      d,
      g,
      members,
      count: members.length,
      totals: {
        forward: average(f, rosterSize.F),
        defence: average(d, rosterSize.D),
        goalie: average(g, rosterSize.G),
        total: average(members, 23),
        veterans: members.filter((p) => p.nhlPlayerId && best[p.nhlPlayerId])
          .length,
      },
    };
  });
}

function lineup({
  f,
  d,
  g,
  ...roster
}: ReturnType<typeof selectRosters>[number]) {
  // A fifth centre can free a top-six forward to play wing even when
  // that depth centre ranks 13th. Otherwise dress the strongest 12 while
  // keeping at least four penalty killers dressed when available.
  const centres = f.filter(centre);
  const needDepthCentre =
    centres.length === 5 &&
    (f.slice(0, 4).filter(centre).length >= 3 ||
      f.slice(0, 6).filter(centre).length >= 4);
  const spareCentre = centres.length > 4 && !needDepthCentre;
  const pkCount = f.filter(hasPk).length;
  const sparePk = pkCount > requiredPkForwards;
  const extraForward =
    f.length === 13
      ? ([...f]
          .reverse()
          .find((p) => (spareCentre || !centre(p)) && (sparePk || !hasPk(p))) ??
        [...f].reverse().find((p) => spareCentre || !centre(p)))
      : undefined;
  const { lines: forwards, shutdownLine } = optimizeBottomSix(
    forwardLines(f.filter((p) => p !== extraForward)),
  );
  const pkDefCount = d.filter(hasPk).length;
  const sparePkDef = pkDefCount > requiredPkDefenders;
  const extraDefender =
    d.length === 7
      ? ([...d].reverse().find((p) => sparePkDef || !hasPk(p)) ?? d[6])
      : undefined;
  return {
    ...roster,
    forwards,
    shutdownLine,
    pkForwards: f.filter((p) => p !== extraForward && hasPk(p)).length,
    defence: assign(
      d.filter((p) => p !== extraDefender),
      ["LD", "RD"],
      3,
    ),
    extraForward: extraSkater(extraForward),
    extraDefender: extraSkater(extraDefender),
    goalies: g,
  };
}

export function projectRosters(pool: readonly Candidate[]) {
  return selectRosters(pool, false).map(lineup);
}

// Explicit eligibility keeps unknown country codes and non-European teams out.
const europe = new Set([
  "Albania",
  "Andorra",
  "Austria",
  "Belarus",
  "Belgium",
  "Bosnia and Herzegovina",
  "Bulgaria",
  "Croatia",
  "Denmark",
  "Estonia",
  "France",
  "Germany",
  "Great Britain",
  "Greece",
  "Hungary",
  "Iceland",
  "Ireland",
  "Italy",
  "Kosovo",
  "Latvia",
  "Liechtenstein",
  "Lithuania",
  "Luxembourg",
  "Malta",
  "Moldova",
  "Monaco",
  "Montenegro",
  "Netherlands",
  "North Macedonia",
  "Norway",
  "Poland",
  "Portugal",
  "Romania",
  "San Marino",
  "Serbia",
  "Slovakia",
  "Slovenia",
  "Spain",
  "Switzerland",
  "Ukraine",
  "United Kingdom",
  "Vatican City",
  "ALB",
  "AND",
  "BEL",
  "BIH",
  "BGR",
  "BUL",
  "HRV",
  "CRO",
  "GRC",
  "GRE",
  "HUN",
  "ISL",
  "IRL",
  "XKX",
  "LIE",
  "LUX",
  "MLT",
  "MDA",
  "MCO",
  "MNE",
  "MKD",
  "PRT",
  "POR",
  "ROU",
  "SMR",
  "SRB",
  "ESP",
  "VAT",
]);

export function internationalProjections(
  pools: ReadonlyMap<string, Candidate[]>,
) {
  const teams = new Map<string, ReturnType<typeof projectRosters>>();
  const overview = [];
  function register(country: string, pool: Candidate[]) {
    const tiers = selectRosters(pool, depthCountries.has(country));
    const rosters = tiers.slice(0, 2).map(lineup);
    teams.set(country, rosters);
    return {
      rosters,
      rows: tiers.flatMap(({ name, count, totals }, index) => {
        const hasLineup = index < 2;
        return count >= (hasLineup ? 1 : 10)
          ? [{ country, name, count, hasLineup, ...totals }]
          : [];
      }),
    };
  }
  const national = new Map<string, string>();
  const combined = new Map<string, { team: string; tier: string }>();
  const european: Candidate[] = [],
    northAmerican: Candidate[] = [];
  for (const [country, pool] of pools) {
    if (!pool.length) continue;
    const { rosters, rows } = register(country, pool);
    overview.push(...rows);
    for (const roster of rosters) {
      for (const player of roster.members) national.set(player.id, roster.name);
    }
    if (europe.has(country)) european.push(...pool);
    if (country === "Canada" || country === "USA")
      northAmerican.push(...pool.filter((p) => national.get(p.id) !== "A"));
  }
  for (const [name, pool] of [
    ["Europe", european],
    ["North America", northAmerican],
  ] as const) {
    if (!pool.length) continue;
    const { rosters, rows } = register(name, pool);
    overview.push(...rows);
    for (const roster of rosters) {
      for (const player of roster.members)
        combined.set(player.id, { team: name, tier: roster.name });
    }
  }
  const players = Array.from(pools, ([country, pool]) =>
    pool.map((player) => ({
      player,
      country,
      national: national.get(player.id),
      combined: combined.get(player.id),
    })),
  )
    .flat()
    .sort(
      (a, b) =>
        b.player.rating - a.player.rating ||
        a.player.playerName.localeCompare(b.player.playerName),
    );
  return { teams, overview, players };
}
