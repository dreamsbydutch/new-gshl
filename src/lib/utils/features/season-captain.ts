import type {
  Player,
  PlayerSplitStatLine,
  SeasonCaptainCandidate,
  SeasonCaptainRole,
} from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import { PositionGroup, SeasonType } from "../domain/constants";
import letters from "@gshl-lib/config/nhl-letters.json";

function normalize(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function finiteOr(value: number | null | undefined, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// NHL official roster reports, first 30 regular-season games per league year.
// A letter is evidence of leadership, not a prerequisite for selection.
export function captainCandidates(
  rows: readonly PlayerSplitStatLine[],
  players: readonly Pick<Player, "id" | "fullName">[],
  year: number,
  talent: Readonly<Record<string, number | null>>,
  bonuses: Readonly<Record<string, number>> = {},
  replacements: Readonly<Record<string, number>> = {},
  context: {
    previousCaptainId?: string;
    investment?: Readonly<Record<string, number>>;
  } = {},
): SeasonCaptainCandidate[] {
  const roles: Record<string, { C: string[]; A: string[] }> = letters;
  const captains = new Set(roles[year]?.C.map(normalize));
  const alternates = new Set(roles[year]?.A.map(normalize));
  const totals = new Map<
    string,
    { days: number; last: string; adds: number }
  >();
  let latest = "",
    maxDays = 0;
  for (const row of rows) {
    if (row.posGroup !== PositionGroup.F && row.posGroup !== PositionGroup.D)
      continue;
    const entry = totals.get(row.playerId) ?? {
      days: 0,
      last: "",
      adds: 0,
    };
    entry.days += Number(row.days) || 0;
    if (row.seasonType === SeasonType.REGULAR_SEASON)
      entry.adds += Number(row.ADD) || 0;
    if (row.lastRosterDate && row.lastRosterDate > entry.last)
      entry.last = row.lastRosterDate;
    latest = entry.last > latest ? entry.last : latest;
    maxDays = Math.max(maxDays, entry.days);
    totals.set(row.playerId, entry);
  }

  const seen = new Set<string>();
  return players
    .flatMap(({ id, fullName }): SeasonCaptainCandidate[] => {
      if (seen.has(id)) return [];
      seen.add(id);
      const stats = totals.get(id);
      const starter = talent[id] !== undefined;
      // A few older splits lack end dates. Accept those only with full tenure.
      if (
        !stats ||
        !maxDays ||
        (!starter && stats.days < maxDays / 2) ||
        (stats.last && stats.last !== latest) ||
        (!stats.last && stats.days < maxDays)
      )
        return [];
      const name = normalize(fullName);
      const role: SeasonCaptainRole | undefined = captains.has(name)
        ? "C"
        : alternates.has(name)
          ? "A"
          : undefined;
      // Freeze the ranking before play. Current splits only establish
      // availability, so an injury or a hot streak cannot change the order.
      const incumbent = starter && id === context.previousCaptainId;
      const baseTalent = finiteOr(starter ? talent[id] : replacements[id], 65);
      const score =
        baseTalent +
        (role === "C" ? 9 : role === "A" ? 5 : 0) +
        Math.min(4, finiteOr(bonuses[id], 0)) +
        finiteOr(context.investment?.[id], 0) +
        (incumbent ? 8 : 0);
      return [
        {
          id,
          fullName,
          role,
          starter,
          incumbent,
          score,
          last: stats.last,
          adds: stats.adds,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.starter) - Number(a.starter) ||
        Math.round(b.score * 100) - Math.round(a.score * 100) ||
        Number(b.incumbent) - Number(a.incumbent) ||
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
      (move) =>
        move.kind === "trade" &&
        Boolean(move.date) &&
        (!candidate.last || move.date >= candidate.last),
    )
  )
    return false;
  // One add can mark a midseason arrival. Repeated adds suggest a broken stint.
  return candidate.adds <= 1;
}
