import {
  eligibleForSlot,
  isStartingPosition,
} from "../../../src/lib/utils/domain/lineup";
import type { ProjectedPlayer } from "../../../src/lib/types/team-power";
const DEFAULT_SLOTS = [
  "C",
  "C",
  "LW",
  "LW",
  "RW",
  "RW",
  "D",
  "D",
  "D",
  "UTIL",
  "G",
];

export function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    /* Operator records may use CSV. */
  }
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function rosterSlots(season: Record<string, unknown>) {
  const slots = list(season.rosterSpots)
    .filter(isStartingPosition)
    .map((s) => s.trim().toUpperCase());
  return slots.length ? slots : DEFAULT_SLOTS;
}
export function goalieMinimum(season: Record<string, unknown>) {
  return String(season.legacyId ?? season.id) === "1" ? 1 : 2;
}
export function qualification(dailyGoalieCounts: number[], minimum: number) {
  let weeklyCounts = [1];
  for (let day = 0; day < 7; day++) {
    const next = Array.from(
      { length: weeklyCounts.length + dailyGoalieCounts.length - 1 },
      () => 0,
    );
    weeklyCounts.forEach((probability, total) =>
      dailyGoalieCounts.forEach((daily, count) => {
        next[total + count]! += probability * daily;
      }),
    );
    weeklyCounts = next;
  }
  return (
    1 -
    weeklyCounts
      .slice(0, minimum)
      .reduce((sum, probability) => sum + probability, 0)
  );
}
function eligible(player: ProjectedPlayer, slot: string): boolean {
  return slot === "UTIL"
    ? !player.goalie
    : slot === "F"
      ? !player.goalie && eligibleForSlot(player.positions, ["F"])
      : player.positions.includes(slot);
}

/** Highest-value feasible lineup. Augmenting paths preserve multi-position flexibility. */
export function lineup(
  players: ProjectedPlayer[],
  slots: string[],
): ProjectedPlayer[] {
  const assigned = new Map<number, ProjectedPlayer>();
  function place(player: ProjectedPlayer, seen: Set<number>): boolean {
    for (let index = 0; index < slots.length; index++) {
      if (seen.has(index) || !eligible(player, slots[index]!)) continue;
      seen.add(index);
      const occupant = assigned.get(index);
      if (!occupant || place(occupant, seen)) {
        assigned.set(index, player);
        return true;
      }
    }
    return false;
  }
  for (const player of players) place(player, new Set());
  return [...assigned.values()];
}
