export interface Candidate {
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

function fits(p: Candidate, slot: string) {
  if (p.position === "D") {
    if (p.positions.some((pos) => pos === "LD" || pos === "RD"))
      return p.positions.includes(slot);
    return p.hand === slot[0];
  }
  return (
    p.positions.includes(slot) ||
    (slot !== "C" && p.positions.includes(slot[0]!))
  );
}

// Keep the selected players fixed. Try each remaining column capacity once
// to maximize natural fits, giving higher-ranked centres priority on ties.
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
      if (counts[i]! >= depth) return;
      const next = place(counts.map((n, j) => n + Number(j === i)));
      const natural = fits(player, slot);
      const cost =
        next.cost +
        (natural ? 0 : 1000 + players.length - index) +
        (slot === "C" ? (natural ? index : 100) : 0) +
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

export function projectRosters(pool: readonly Candidate[]) {
  const sorted = pool
    .filter((p) => Number.isFinite(p.rating))
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        a.playerName.localeCompare(b.playerName) ||
        a.id.localeCompare(b.id),
    );
  const take = (pos: string, size: number, tier: number) =>
    sorted
      .filter((p) => p.position === pos)
      .slice(size * tier, size * (tier + 1));
  return ["A", "B"].map((name, tier) => {
    const f = take("F", 12, tier),
      d = take("D", 6, tier),
      g = take("G", 3, tier);
    return {
      name,
      count: f.length + d.length + g.length,
      forwards: assign(f, ["LW", "C", "RW"], 4),
      defence: assign(d, ["LD", "RD"], 3),
      goalies: g,
    };
  });
}
