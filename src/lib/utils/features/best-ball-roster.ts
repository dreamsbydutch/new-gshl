import type { LineupTier, Player, PlayerPosition } from "@gshl-types";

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

export const rosterLimit = slots.length + reserveLimit;

// Keep earlier players in the main group, moving them between eligible
// positions when that opens a slot for another player.
export function matchRoster<T extends { nhlPos: readonly string[] }>(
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

export function sameStarterGroup(
  outgoing: readonly string[],
  incoming: readonly string[],
) {
  const group = (position: string) =>
    ["LW", "C", "RW"].includes(position) ? "F" : position;
  return outgoing.some((pos) =>
    incoming.some((next) => group(pos) === group(next)),
  );
}

// Every combination of wins must fit, even if a conditional drop never occurs.
export function commitmentsFit<T, B>(
  initial: T,
  bids: readonly B[],
  apply: (current: T, bid: B) => T | null,
) {
  const outcomes = [initial];
  for (const bid of bids) {
    const count = outcomes.length;
    for (let i = 0; i < count; i++) {
      const next = apply(outcomes[i]!, bid);
      if (!next) return false;
      outcomes.push(next);
    }
  }
  return true;
}

export function waiverFitsLineup(
  players: readonly Pick<Player, "id" | "nhlPos">[],
  main: readonly string[],
  positions: readonly string[],
  dropId?: string,
  bids: readonly {
    tier: LineupTier;
    positions: readonly string[];
    dropId?: string;
    playerId: string;
  }[] = [],
) {
  if (
    dropId &&
    !sameStarterGroup(
      players.find((p) => p.id === dropId)?.nhlPos ?? [],
      positions,
    )
  )
    return false;
  const retained = players.filter(
    (p) => main.includes(p.id) && p.id !== dropId,
  );
  const initial = [...retained, { id: "incoming", nhlPos: positions }];
  return (
    !matchRoster(initial).reserves.length &&
    commitmentsFit(
      initial,
      bids.filter((b) => b.tier === "main"),
      (roster, bid) => {
        if (bid.dropId && !roster.some((p) => p.id === bid.dropId)) return null;
        const next = [
          ...roster.filter((p) => p.id !== bid.dropId),
          { id: bid.playerId, nhlPos: bid.positions },
        ];
        return matchRoster(next).reserves.length ? null : next;
      },
    )
  );
}

function rating(player: Candidate) {
  return player.overallRating ?? 0;
}

export function compareRosterTalent(a: Candidate, b: Candidate) {
  return rating(b) - rating(a) || a.id.localeCompare(b.id);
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

export function seedRoster<T extends Candidate>(players: readonly T[]) {
  return matchRoster([...players].sort(compareRosterTalent));
}

export function arrangeRoster<T extends Candidate>(players: readonly T[]) {
  const { main, reserves } = seedRoster(players);
  const ranked = (start: number, end: number) =>
    main
      .slice(start, end)
      .flatMap(({ player }) => (player ? [player] : []))
      .sort(compareRosterTalent);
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

export function cardStatsVisibility(
  visible: { schedule: boolean; stats: "off" | "stats" | "ranks" },
  waiversOpen: boolean,
) {
  const roster = visible.stats !== "off";
  const waivers = waiversOpen && (roster || !visible.schedule);
  return { roster, waivers };
}
