import type {
  Competition,
  InternationalGame,
  InternationalRecord,
} from "../../types/international";

export function edition(competition: Competition, year: number) {
  if (competition === "world-juniors") return year + " World Juniors";
  if (year === 2025) return "2025 4 Nations Face-Off";
  if (year <= 1974) return year + " Summit Series";
  if (year <= 1991) return year + " Canada Cup";
  if ([1996, 2004, 2016].includes(year)) return year + " World Cup";
  return year + " Olympics";
}

// IIHF Guide & Record Book, All Medallists Year-by-Year, World Junior Championship.
// https://content-delivery-api.iihf.com/media/upzdr0kh/2027-iihf-gr-5-nov.pdf
// Before 1996 the archive lacks a full medal round. Use its historical team aliases.
const juniorPodiums: Record<number, readonly [string, string, string]> = {
  1977: ["Russia", "Canada", "Czechia"],
  1978: ["Russia", "Sweden", "Canada"],
  1979: ["Russia", "Czechia", "Sweden"],
  1980: ["Russia", "Finland", "Sweden"],
  1981: ["Sweden", "Finland", "Russia"],
  1982: ["Canada", "Czechia", "Finland"],
  1983: ["Russia", "Czechia", "Canada"],
  1984: ["Russia", "Finland", "Czechia"],
  1985: ["Canada", "Czechia", "Russia"],
  1986: ["Russia", "Canada", "USA"],
  1987: ["Finland", "Czechia", "Sweden"],
  1988: ["Canada", "Russia", "Finland"],
  1989: ["Russia", "Sweden", "Czechia"],
  1990: ["Canada", "Russia", "Czechia"],
  1991: ["Canada", "Russia", "Czechia"],
  1992: ["Russia", "Sweden", "USA"],
  1993: ["Canada", "Sweden", "Czechia"],
  1994: ["Canada", "Sweden", "Russia"],
  1995: ["Canada", "Russia", "Sweden"],
};

export function medalTable(
  competition: Competition,
  games: readonly InternationalGame[],
) {
  const byYear = new Map<number, InternationalGame[]>();
  for (const game of games) {
    const group = byYear.get(game.year) ?? [];
    group.push(game);
    byYear.set(game.year, group);
  }
  const rows = new Map<
    string,
    { team: string; gold: number[]; silver: number[]; bronze: number[] }
  >();
  function award(
    year: number,
    team: string,
    medal: "gold" | "silver" | "bronze",
  ) {
    if (!rows.has(team))
      rows.set(team, { team, gold: [], silver: [], bronze: [] });
    const row = rows.get(team)!;
    row[medal].push(year);
    rows.set(team, row);
  }
  for (const [year, group] of [...byYear].sort(([a], [b]) => b - a)) {
    const podium =
      competition === "world-juniors" ? juniorPodiums[year] : undefined;
    if (podium) {
      award(year, podium[0], "gold");
      award(year, podium[1], "silver");
      award(year, podium[2], "bronze");
      continue;
    }
    const wins = new Map<string, number>();
    for (const game of group) {
      if (game.phase !== "gold") continue;
      for (const side of [game.teamA, game.teamB]) {
        wins.set(
          side.team,
          (wins.get(side.team) ?? 0) + Number(side.result === "W"),
        );
      }
    }
    const [first, second] = [...wins].sort((a, b) => b[1] - a[1]);
    const series =
      competition === "best-on-best" &&
      [1976, 1984, 1987, 1991, 1996, 2016].includes(year);
    if (
      first &&
      second &&
      first[1] > second[1] &&
      first[1] >= (series ? 2 : 1)
    ) {
      award(year, first[0], "gold");
      award(year, second[0], "silver");
    }
    const bronze = group.find((g) => g.phase === "bronze");
    const winner =
      bronze && [bronze.teamA, bronze.teamB].find((s) => s.result === "W");
    if (winner) award(year, winner.team, "bronze");
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.gold.length - a.gold.length ||
      b.silver.length - a.silver.length ||
      b.bronze.length - a.bronze.length ||
      a.team.localeCompare(b.team),
  );
}

export function phaseName(phase: string) {
  const labels: Record<string, string> = {
    "1st rd": "First round",
    prelim: "Preliminary",
    quarter: "Quarterfinal",
    semi: "Semifinal",
    bronze: "Bronze medal",
    gold: "Final",
    fifth: "Fifth place",
    seventh: "Seventh place",
    summit: "Summit Series",
  };
  return labels[phase] ?? phase.charAt(0).toUpperCase() + phase.slice(1);
}

export function filterGames(
  games: readonly InternationalGame[],
  year: string,
  phase: string,
  team: string,
  opponent: string,
) {
  return games.filter((g) => {
    const teams = [g.teamA.team, g.teamB.team];
    return (
      (!year || String(g.year) === year) &&
      (!phase || phase === g.phase) &&
      (!team || teams.includes(team)) &&
      (!opponent || teams.includes(opponent))
    );
  });
}

export function teamRecords(
  games: readonly InternationalGame[],
  sort: Exclude<keyof InternationalRecord, "team"> = "points",
) {
  const records = new Map<string, InternationalRecord>();
  for (const { teamA, teamB } of games) {
    for (const [side, other] of [
      [teamA, teamB],
      [teamB, teamA],
    ] as const) {
      const { team, result, score, points } = side;
      const r = records.get(team) ?? {
        team,
        gp: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        gf: 0,
        ga: 0,
        diff: 0,
        points: 0,
        winPct: 0,
      };
      r.gp++;
      r.points += points;
      r.gf += score;
      r.ga += other.score;
      r.diff = r.gf - r.ga;
      if (result === "W") r.wins++;
      else if (result === "L") r.losses++;
      else r.ties++;
      r.winPct = (100 * r.wins) / r.gp;
      records.set(team, r);
    }
  }
  return [...records.values()].sort(
    (a, b) =>
      b[sort] - a[sort] ||
      b.diff - a.diff ||
      b.gf - a.gf ||
      a.team.localeCompare(b.team),
  );
}
