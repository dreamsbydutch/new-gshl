import type { RoleEvidence } from "./forward-roles";
import { normalizeEligiblePositions } from "./player-position";

export type ForwardProfile = {
  id: string;
  nhlApiId?: string | null;
  isActive?: boolean | null;
  posGroup?: string | null;
  nhlPos?: string[] | null;
};

export function planForwardUpdates(
  players: readonly ForwardProfile[],
  evidence: readonly (RoleEvidence & { nhlApiId: string })[],
) {
  const byNhlId = new Map<string, ForwardProfile | null>();
  for (const player of players) {
    const key = player.nhlApiId?.trim();
    if (key) byNhlId.set(key, byNhlId.has(key) ? null : player);
  }
  const updates: {
    id: string;
    before: string[];
    data: { nhlPos: string[] };
  }[] = [];
  let held = 0,
    unmatched = 0,
    ambiguous = 0;
  const seen = new Set<string>();
  for (const row of evidence) {
    if (!row.nhlApiId || seen.has(row.nhlApiId))
      throw Error("Invalid role identity");
    seen.add(row.nhlApiId);
    const player = byNhlId.get(row.nhlApiId);
    if (player === undefined) {
      unmatched++;
      continue;
    }
    if (!player) {
      ambiguous++;
      continue;
    }
    const before = normalizeEligiblePositions(player.nhlPos);
    if (
      !player.isActive ||
      player.posGroup !== "F" ||
      before.some((p) => p === "D" || p === "G") ||
      row.reason !== "supported" ||
      !row.positions.length
    ) {
      held++;
      continue;
    }
    if (before.join("/") !== row.positions.join("/"))
      updates.push({
        id: player.id,
        before,
        data: { nhlPos: [...row.positions] },
      });
  }
  return { updates, held, unmatched, ambiguous };
}
