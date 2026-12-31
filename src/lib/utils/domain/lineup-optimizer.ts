import type { LineupInput, LineupSlot } from "../../types/lineup";
import {
  computePlayerDayLineupFlags,
  isStarter,
  hasPlayed,
  missingPlayedRating,
  lineupPosition,
  skaterPositions,
} from "./lineup-accounting";

export function buildLineupStructureFromRosterSpots(
  spots: readonly unknown[],
): LineupSlot[] {
  return spots
    .map(lineupPosition)
    .filter(isStarter)
    .map((position) => ({
      position,
      eligiblePositions: position === "Util" ? skaterPositions : [position],
    }));
}
const standard = buildLineupStructureFromRosterSpots([
  "LW",
  "LW",
  "C",
  "C",
  "RW",
  "RW",
  "D",
  "D",
  "D",
  "Util",
  "G",
]);

export function normalizeLineupPositions(nhlPos: unknown) {
  const tokens = (
    Array.isArray(nhlPos)
      ? nhlPos.filter((p): p is string => typeof p === "string").join(",")
      : typeof nhlPos === "string"
        ? nhlPos
        : ""
  )
    .replace(/[\[\]"']/g, "")
    .split(/[,/|;]+/)
    .map(lineupPosition);
  return [...new Set(tokens.filter(Boolean))];
}
function positions(row: LineupInput) {
  const tokens = normalizeLineupPositions(row.nhlPos);
  const daily = lineupPosition(row.dailyPos);
  if (isStarter(daily)) tokens.push(daily);
  return new Set(tokens);
}
function eligible(tokens: Set<string>, allowed: readonly string[]) {
  return allowed.some(
    (p) =>
      tokens.has(p) ||
      (p === "Util" && skaterPositions.some((pos) => tokens.has(pos))),
  );
}
export function isEligibleForPosition(
  row: LineupInput,
  allowed: readonly string[],
) {
  return eligible(positions(row), allowed);
}

// Matchable player sets form a transversal matroid. Accepting candidates in
// priority order with augmenting paths gives a maximum-weight full matching
// for player-only scores. Slot-dependent draft weights use their own DP.
export function matchLineup<T>(
  ordered: readonly T[],
  slots: readonly LineupSlot[],
  canPlay: (row: T, slot: LineupSlot) => boolean,
  previous?: (row: T) => unknown,
) {
  // Prefer existing legal slots to avoid writing equivalent permutations.
  const edges = ordered.map((row) => {
    const preferred = lineupPosition(previous?.(row));
    const first: number[] = [],
      other: number[] = [];
    slots.forEach((slot, i) => {
      if (canPlay(row, slot))
        (preferred === slot.position ? first : other).push(i);
    });
    return first.concat(other);
  });
  const owners = new Map<number, number>();
  function place(i: number, seen: Set<number>): boolean {
    const choices = edges[i]!;
    for (const j of choices)
      if (!owners.has(j)) {
        owners.set(j, i);
        return true;
      }
    for (const j of choices) {
      if (seen.has(j)) continue;
      seen.add(j);
      if (place(owners.get(j)!, seen)) {
        owners.set(j, i);
        return true;
      }
    }
    return false;
  }
  for (let i = 0; i < ordered.length && owners.size < slots.length; i++)
    place(i, new Set());
  return new Map(
    [...owners].map(([j, i]) => [ordered[i]!, slots[j]!.position] as const),
  );
}

const played = (p: LineupInput) => hasPlayed(p.GP);
const starter = (p: LineupInput) => played(p) && isStarter(p.dailyPos);
const score = (p: LineupInput) =>
  Number.isFinite(Number(p.Rating)) ? Number(p.Rating) : 0;

export function validateTeamDayRoster(
  players: readonly LineupInput[],
  context = "lineup",
) {
  const seen = new Set<string>();
  for (const p of players) {
    const id =
      typeof p.playerId === "string" || typeof p.playerId === "number"
        ? String(p.playerId).trim()
        : "";
    if (!id || seen.has(id))
      throw Error(
        "Invalid team-day roster (" +
          context +
          "): missing or duplicate playerId " +
          id,
      );
    seen.add(id);
  }
}

export function assignLineup(
  players: readonly LineupInput[],
  slots: readonly LineupSlot[] = standard,
  mode: "full" | "best" | "roster" = "roster",
) {
  validateTeamDayRoster(players);
  const open = [...slots];
  const assigned = new Map<string, string>();
  const candidates = [];
  for (const row of players) {
    const id = String(row.playerId);
    if (mode === "best" && !played(row)) continue;
    if (mode === "full" && starter(row)) {
      const position = lineupPosition(row.dailyPos);
      const j = open.findIndex(
        (slot) => lineupPosition(slot.position) === position,
      );
      if (j < 0)
        throw Error(
          "Unable to reserve played daily-lineup slot(s) in fullPos: " +
            id +
            ":" +
            position,
        );
      open.splice(j, 1);
      assigned.set(id, position);
    } else
      candidates.push({ id, row, tokens: positions(row), rating: score(row) });
  }
  candidates.sort(
    (a, b) =>
      (mode === "full" ? Number(played(b.row)) - Number(played(a.row)) : 0) ||
      b.rating - a.rating ||
      Number(starter(b.row)) - Number(starter(a.row)) ||
      (mode === "full" && !played(a.row)
        ? Number(isStarter(b.row.fullPos)) - Number(isStarter(a.row.fullPos))
        : 0) ||
      a.tokens.size - b.tokens.size ||
      a.id.localeCompare(b.id),
  );
  for (const [candidate, position] of matchLineup(
    candidates,
    open,
    ({ tokens }, slot) =>
      (lineupPosition(slot.position) === "Util" && tokens.has("Util")) ||
      eligible(tokens, slot.eligiblePositions),
    ({ row }) =>
      mode === "full" ? row.fullPos : mode === "best" ? row.bestPos : undefined,
  ))
    assigned.set(candidate.id, position);
  return Object.fromEntries(assigned);
}

export function optimizeLineup<T extends LineupInput>(
  players: readonly T[],
  slots: readonly LineupSlot[] = standard,
) {
  if (
    players.some(
      (row) =>
        row.lineupAccountingFinalized !== false && missingPlayedRating(row),
    )
  )
    throw Error("Played lineup requires a finite rating");
  const full = assignLineup(players, slots, "full");
  const best = assignLineup(players, slots, "best");
  return players.map((row) => {
    const id = String(row.playerId);
    const next = {
      ...row,
      fullPos: Object.hasOwn(full, id) ? full[id]! : "BN",
      bestPos: Object.hasOwn(best, id) ? best[id]! : "BN",
    };
    return {
      ...next,
      GS: starter(row) ? 1 : "",
      ...computePlayerDayLineupFlags(next),
    };
  });
}
