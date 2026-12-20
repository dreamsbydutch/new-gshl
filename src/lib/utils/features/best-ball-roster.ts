import type { Player, PlayerPosition } from "@gshl-types";

type Candidate = Pick<Player, "id" | "nhlPos" | "overallRating" | "handedness">;
const slots: PlayerPosition[] = [
  "LW",
  "C",
  "RW",
  "LW",
  "C",
  "RW",
  "LW",
  "C",
  "RW",
  "D",
  "D",
  "D",
  "D",
  "G",
  "G",
];
export const reserveLimit = 8;
export const moveLimit = 4;
export const waiverLimit = 2;

export { leagueDay as managementDate } from "../core/league-day";

// Keep earlier players in the main group, moving them between eligible
// positions when that opens a slot for another player.
function matchRoster<T extends { nhlPos: readonly string[] }>(
  players: readonly T[],
) {
  const main = slots.map((position) => ({
    position,
    player: null as T | null,
  }));
  function place(player: T, visited: Set<number>): boolean {
    const open = main.find(
      (slot) => !slot.player && player.nhlPos.includes(slot.position),
    );
    if (open) {
      open.player = player;
      return true;
    }
    for (const [index, slot] of main.entries()) {
      if (visited.has(index) || !player.nhlPos.includes(slot.position))
        continue;
      visited.add(index);
      if (!slot.player || place(slot.player, visited)) {
        slot.player = player;
        return true;
      }
    }
    return false;
  }
  const reserves = players.filter((player) => !place(player, new Set()));
  return { main, reserves };
}

export function waiverFitsLineup(
  players: readonly Pick<Player, "id" | "nhlPos">[],
  main: readonly string[],
  positions: readonly string[],
  dropId?: string,
) {
  const retained = players.filter(
    (p) => main.includes(p.id) && p.id !== dropId,
  );
  return (
    matchRoster([...retained, { nhlPos: positions }]).reserves.length === 0
  );
}

function rating(player: Candidate) {
  return player.overallRating ?? 0;
}

// In descending rating order, a player always takes the highest open line
// at their chosen position. Only the choice of wing/center needs a search.
function forwardLines<T extends Candidate>(forwards: T[]) {
  const positions = ["LW", "C", "RW"] as const;
  const lines = Array<T | null>(9).fill(null);
  const counts = [0, 0, 0];
  const totals = [0, 0, 0];
  let best = lines.slice();
  let first = -Infinity;
  let second = -Infinity;
  function assign(index: number) {
    const player = forwards[index];
    if (!player) {
      if (totals[0]! > first || (totals[0] === first && totals[1]! > second)) {
        first = totals[0]!;
        second = totals[1]!;
        best = lines.slice();
      }
      return;
    }
    for (const [column, position] of positions.entries()) {
      const row = counts[column]!;
      if (row >= 3 || !player.nhlPos.includes(position)) continue;
      const slot = row * 3 + column;
      const previous = totals[row]!;
      lines[slot] = player;
      counts[column] = row + 1;
      totals[row] = previous + Math.round(rating(player) * 100);
      assign(index + 1);
      totals[row] = previous;
      counts[column] = row;
      lines[slot] = null;
    }
  }
  assign(0);
  return best;
}

export function arrangeRoster<T extends Candidate>(players: readonly T[]) {
  const byRating = (a: T, b: T) =>
    rating(b) - rating(a) || a.id.localeCompare(b.id);
  const { main, reserves } = matchRoster([...players].sort(byRating));
  const ranked = (start: number, end: number) =>
    main
      .slice(start, end)
      .flatMap(({ player }) => (player ? [player] : []))
      .sort(byRating);
  const forwards = forwardLines(ranked(0, 9));
  const defense = ranked(9, 13);
  const goalies = ranked(13, 15);
  const side = (player?: T) => {
    const hand = player?.handedness?.trim().toUpperCase();
    return hand === "L" || hand === "LEFT"
      ? -1
      : hand === "R" || hand === "RIGHT"
        ? 1
        : 0;
  };
  const pairs = [0, 2].flatMap((i) => {
    const left = defense[i],
      right = defense[i + 1];
    return side(left) > side(right) ? [right, left] : [left, right];
  });
  const ordered = [...forwards, ...pairs, ...goalies];
  return {
    main: main.map(({ position }, i) => ({
      position,
      player: ordered[i] ?? null,
    })),
    reserves,
  };
}

export function planMove<T extends Candidate>(
  players: readonly T[],
  mainIds: readonly string[],
  used: number,
  promote: readonly string[],
  demote: readonly string[],
) {
  if (
    used + promote.length > moveLimit ||
    !promote.length ||
    promote.length !== demote.length ||
    new Set(promote).size !== promote.length ||
    promote.some((id) => mainIds.includes(id))
  )
    return null;
  const next = new Set(mainIds);
  for (const id of demote) if (!next.delete(id)) return null;
  for (const id of promote) next.add(id);
  const selected = players.filter((player) => next.has(player.id));
  if (
    selected.length !== next.size ||
    players.length - next.size > reserveLimit ||
    matchRoster(selected).reserves.length
  )
    return null;
  return [...next];
}

export function appearanceLimits(days: number) {
  return {
    Skaters: Math.floor(6.5 * days),
    C: 2 * days,
    LW: Math.round((12 * days) / 7),
    RW: Math.round((12 * days) / 7),
    D: Math.round((18 * days) / 7),
  };
}
