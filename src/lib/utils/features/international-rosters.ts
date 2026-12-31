import nationalTeams from "../../data/international-national-teams.json";
import experience from "../../data/international-experience.json";
import { NHL_GOALS_PER_WIN } from "../domain/nhl-war-units";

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

// 2026 intlPlayerAppearances snapshot. Each confirmed tournament counts once
// per NHL ID. Roster-only selections and junior events carry no weight.
const best: Record<number, number> = experience.best;
const worlds: Record<number, number> = experience.worlds;
const lastEvent: Record<string, number> = experience.lastEvent;

export function rosterExperience(
  id: number,
  country: string,
  birthYear?: number | null,
) {
  const latest = lastEvent[country];
  const appearances = best[id] ?? 0;
  return {
    best: appearances,
    worlds: worlds[id] ?? 0,
    // Protect newcomers when we can't establish a previous opportunity.
    protected:
      !appearances && (!latest || !birthYear || latest - birthYear < 21),
  };
}

export interface Candidate {
  country?: string;
  experience?: ReturnType<typeof rosterExperience>;
  nhlPlayerId?: number;
  estimatedCountry?: boolean;
  id: string;
  playerName: string;
  nhlTeam: string[];
  position: string;
  positions: string[];
  hand?: string | null;
  rating: number;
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
function centreOrder(players: Candidate[]) {
  return [
    ...players.filter(pureCentre),
    ...players.filter((p) => centre(p) && !pureCentre(p)),
  ];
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
function assign(players: Candidate[], slots: string[], depth: number) {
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
      const next = place(counts.map((n, j) => n + Number(j === i)));
      const natural = fits(player, slot);
      const cost =
        next.cost +
        (natural
          ? 0
          : (pureCentre(player) ? 100 : 1000) + players.length - index) +
        counts[i]!;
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

function forwardLines(players: Candidate[]) {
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
  const middle = [...centres, ...fill, ...emergency].map((p) => ({
    ...p,
    adjusted: !centre(p),
  }));
  const sides = assign(
    players.filter((p) => !middle.some((c) => c.id === p.id)),
    ["LW", "RW"],
    4,
  );
  return [sides[0]!, { slot: "C", players: middle }, sides[1]!];
}

function selectionOrder(pool: readonly Candidate[]) {
  const talent = pool
    .filter((p) => Number.isFinite(p.rating))
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        a.playerName.localeCompare(b.playerName) ||
        a.id.localeCompare(b.id),
    );
  const ceiling = new Map<string, number>();
  return talent
    .map((player) => {
      const prior = player.experience;
      const bonus = prior
        ? Math.min(2, prior.best) * 0.04 + Math.min(2, prior.worlds) * 0.01
        : 0;
      // The stable sort preserves a younger player's WAR rank against veterans
      // below them, without granting fictional experience or changing NHL WAR.
      const score = Math.min(
        player.rating + bonus * NHL_GOALS_PER_WIN,
        ceiling.get(player.position) ?? Infinity,
      );
      if (prior?.protected) ceiling.set(player.position, player.rating);
      return { player, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ player }) => player);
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

function selectRosters(pool: readonly Candidate[], includeDepth: boolean) {
  const sorted = selectionOrder(pool);
  // Lock in each roster before considering centre eligibility or wing fit.
  const take = (pos: string, size: number, tier: number) =>
    sorted
      .filter((p) => p.position === pos)
      .slice(size * tier, size * (tier + 1));
  return rosterLevels.slice(0, includeDepth ? 4 : 2).map((name, tier) => {
    const f = take("F", 13, tier),
      d = take("D", 7, tier),
      g = take("G", 3, tier);
    const members = [...f, ...d, ...g];
    // Ratings are stored in goals. Convert only after summing, at display time.
    const sum = (players: Candidate[]) =>
      players.reduce((total, p) => total + p.rating, 0);
    const total = sum(members);
    return {
      name,
      f,
      d,
      g,
      members,
      count: members.length,
      totals: {
        forward: sum(f),
        defence: sum(d),
        goalie: sum(g),
        total,
        average: members.length ? total / members.length : 0,
        veterans: members.filter((p) => p.experience?.best).length,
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
  // Keep the four preferred centres in the lineup even if one ranks 13th.
  const middle = centreOrder(f).slice(0, 4);
  const extraForward =
    f.length === 13
      ? [...f].reverse().find((p) => !middle.includes(p))
      : undefined;
  return {
    ...roster,
    forwards: forwardLines(f.filter((p) => p !== extraForward)),
    defence: assign(d.slice(0, 6), ["LD", "RD"], 3),
    extraForward: extraSkater(extraForward),
    extraDefender: extraSkater(d[6]),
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
