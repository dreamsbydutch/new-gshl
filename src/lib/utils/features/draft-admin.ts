import {
  validateLineupIds,
  reservePosition,
  eligibleForSlot,
  lineupPositions,
} from "../domain/lineup";

import type { LineupAssignment, LineupCandidate } from "@gshl-types";
import { RosterPosition } from "../domain/constants";
import {
  DRAFT_ROSTER_BENCH_WEIGHT,
  DRAFT_ROSTER_LINEUP_SLOTS,
} from "./draft-roster-board";

export type { LineupAssignment } from "@gshl-types";

const getPlayerRating = (player: LineupCandidate): number =>
  Number.isFinite(player.overallRating) ? player.overallRating! : 0;

/** Weighted assignment for draft projections and roster displays. */
export function generateLineupAssignments(
  players: readonly LineupCandidate[] | null | undefined,
): LineupAssignment[] {
  if (!players?.length) {
    return [];
  }

  validateLineupIds(players.map((p) => p.id));
  const assignments: LineupAssignment[] = [];
  const usedPlayerIds = new Set<string>();
  const sortedPlayers = [...players].sort(
    (a, b) =>
      getPlayerRating(b) - getPlayerRating(a) || a.id.localeCompare(b.id),
  );

  // Preserve IR slots so they are never reassigned automatically.
  for (const player of sortedPlayers) {
    const saved = reservePosition(player.lineupPos);
    if (saved) {
      assignments.push({ playerId: player.id, lineupPos: saved });
      usedPlayerIds.add(player.id);
    }
  }

  const availablePlayers = sortedPlayers.filter(
    (player) => !usedPlayerIds.has(player.id),
  );
  // Descending masks prevent reusing the current player. Store only the
  // chosen slot per layer and recover the winning path once at the end.
  const slots = DRAFT_ROSTER_LINEUP_SLOTS;
  const size = 1 << slots.length;
  const scores = new Float64Array(size).fill(-Infinity);
  scores[0] = 0;
  const decisions = new Uint8Array(size * availablePlayers.length);
  let reachable = 0;
  for (const [i, player] of availablePlayers.entries()) {
    const rating = getPlayerRating(player);
    const positions = lineupPositions(player.nhlPos);
    const eligible = slots.reduce(
      (mask, slot, j) =>
        eligibleForSlot(positions, slot.eligible) ? mask | (1 << j) : mask,
      0,
    );
    for (let mask = reachable; mask >= 0; mask--) {
      const base = scores[mask]!;
      if (base === -Infinity) continue;
      for (let open = eligible & ~mask; open; open &= open - 1) {
        const bit = open & -open;
        const j = 31 - Math.clz32(bit);
        const next = mask | bit;
        const score =
          base + rating * (slots[j]!.weight - DRAFT_ROSTER_BENCH_WEIGHT);
        if (score <= scores[next]!) continue;
        scores[next] = score;
        decisions[i * size + next] = j + 1;
      }
    }
    reachable |= eligible;
  }
  let best = 0;
  const count = (mask: number) => {
    let n = 0;
    for (; mask; mask &= mask - 1) n++;
    return n;
  };
  for (let mask = 1; mask <= reachable; mask++) {
    if (
      scores[mask]! > scores[best]! ||
      (scores[mask] === scores[best] && count(mask) > count(best))
    )
      best = mask;
  }
  const starters = new Map<number, string>();
  for (let i = availablePlayers.length - 1; i >= 0 && best; i--) {
    const j = decisions[i * size + best]! - 1;
    if (j < 0) continue;
    starters.set(j, availablePlayers[i]!.id);
    best ^= 1 << j;
  }
  for (const [j, slot] of slots.entries()) {
    const playerId = starters.get(j);
    if (!playerId) continue;
    assignments.push({ playerId, lineupPos: slot.position });
    usedPlayerIds.add(playerId);
  }

  for (const player of sortedPlayers) {
    if (usedPlayerIds.has(player.id)) {
      continue;
    }

    assignments.push({ playerId: player.id, lineupPos: RosterPosition.BN });
    usedPlayerIds.add(player.id);
  }

  return assignments;
}
