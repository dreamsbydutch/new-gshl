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
