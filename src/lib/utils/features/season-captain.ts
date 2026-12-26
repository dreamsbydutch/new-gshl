import type { Player, PlayerSplitStatLine } from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import letters from "@gshl-lib/config/nhl-letters.json";

function normalize(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

// NHL official roster reports, first 30 regular-season games per league year.
// A letter is evidence of leadership, not a prerequisite for selection.
export function captainCandidates(
  rows: readonly PlayerSplitStatLine[],
  players: readonly Pick<Player, "id" | "fullName">[],
  year: number,
) {
  const roles: Record<string, { C: string[]; A: string[] }> = letters;
  const captains = new Set(roles[year]?.C.map(normalize));
  const alternates = new Set(roles[year]?.A.map(normalize));
  const totals = new Map<
    string,
    { days: number; gp: number; rating: number; last: string; adds: number }
  >();
  let latest = "",
    maxDays = 0;
  for (const row of rows) {
    if (row.posGroup !== "F" && row.posGroup !== "D") continue;
    const entry = totals.get(row.playerId) ?? {
      days: 0,
      gp: 0,
      rating: 0,
      last: "",
      adds: 0,
    };
    const gp = Number(row.GP) || 0;
    entry.days += Number(row.days) || 0;
    entry.gp += gp;
    entry.rating += gp * (Number(row.Rating) || 0);
    if (row.seasonType === "RS") entry.adds += Number(row.ADD) || 0;
    if (row.lastRosterDate && row.lastRosterDate > entry.last)
      entry.last = row.lastRosterDate;
    latest = entry.last > latest ? entry.last : latest;
    maxDays = Math.max(maxDays, entry.days);
    totals.set(row.playerId, entry);
  }
  const maxGames = Math.max(1, ...Array.from(totals.values(), (v) => v.gp));
  return players
    .flatMap(({ id, fullName }) => {
      const stats = totals.get(id);
      // A few older splits lack end dates. Accept those only with full tenure.
      if (
        !stats?.gp ||
        !maxDays ||
        stats.days < maxDays / 2 ||
        (stats.last && stats.last !== latest) ||
        (!stats.last && stats.days < maxDays)
      )
        return [];
      const name = normalize(fullName);
      const role = captains.has(name)
        ? "C"
        : alternates.has(name)
          ? "A"
          : undefined;
      const score =
        (35 * stats.days) / maxDays +
        (15 * stats.gp) / maxGames -
        5 * stats.adds +
        (0.35 * stats.rating) / stats.gp +
        (role === "C" ? 15 : role === "A" ? 9 : 0);
      return [
        { id, fullName, role, score, last: stats.last, adds: stats.adds },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.fullName.localeCompare(b.fullName) ||
        a.id.localeCompare(b.id),
    );
}

export function eligibleCaptain(
  teamId: string,
  moves: readonly PlayerTransaction[],
  candidate: { adds: number; last: string },
) {
  const teamMoves = moves.filter((move) =>
    move.teams?.some((team) => team.id === teamId),
  );
  if (teamMoves.some((move) => move.kind === "drop")) return false;
  // Trade records list both clubs. Require roster evidence after the trade.
  if (
    teamMoves.some(
      (move) => move.kind === "trade" && move.date >= candidate.last,
    )
  )
    return false;
  // One add can mark a midseason arrival. Repeated adds suggest a broken stint.
  return candidate.adds <= 1;
}
