import type { Player, PlayerPosition } from "@gshl-types";

type Candidate = Pick<Player, "id" | "nhlPos">;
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

// Keep earlier players in the main group, moving them between eligible
// positions when that opens a slot for another player.
export function arrangeRoster<T extends Candidate>(players: readonly T[]) {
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
    arrangeRoster(selected).reserves.length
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
