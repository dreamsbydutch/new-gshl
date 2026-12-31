import { finiteStatNumber } from "../../src/lib/utils/core/data";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type {
  LineupAssignment,
  LineupCandidate,
  RosterPosition as RosterPositionType,
} from "../../src/lib/types";
import {
  lineupPosition,
  lineupPositions,
  currentReserve,
  lineupSlots,
  matchLineup,
  storedRating,
} from "../../src/lib/utils/domain/lineup";
import { RosterPosition } from "../../src/lib/utils/domain/constants";

function toRosterPosition(value: unknown): RosterPositionType | null {
  value = lineupPosition(value);
  return Object.values(RosterPosition).includes(value as RosterPositionType)
    ? (value as RosterPositionType)
    : null;
}

export function toLineupCandidate(player: Doc<"players">): LineupCandidate {
  return {
    id: String(player._id),
    nhlPos: lineupPositions(player.nhlPos)
      .map(toRosterPosition)
      .filter((position): position is RosterPositionType => position !== null),
    lineupPos: toRosterPosition(player.lineupPos),
    overallRating: finiteStatNumber(player.overallRating),
  };
}

export function storedLineup(
  players: Doc<"players">[],
  spots?: readonly string[],
  current?: ReadonlyMap<string, unknown>,
): LineupAssignment[] {
  const pool = players.map((player) => ({
    ...toLineupCandidate(player),
    rating: storedRating(player.seasonRating, player.overallRating),
  }));
  const protectedSlot = (p: LineupCandidate) =>
    currentReserve(p.id, p.lineupPos, current);
  const selected = matchLineup(
    pool
      .filter((p) => !protectedSlot(p))
      .map((p) => ({ id: p.id, positions: p.nhlPos, rating: p.rating })),
    lineupSlots(spots),
  );
  return pool
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      playerId: p.id,
      lineupPos:
        toRosterPosition(protectedSlot(p) ?? selected.get(p.id)) ??
        RosterPosition.BN,
    }));
}

type LineupRequest = {
  rosterSpots?: readonly string[];
  ownerId: Id<"owners">;
  teamId: Id<"teams">;
  updatedAt: number;
} & (
  | { policy: "draft"; explicitlyIncludedPlayers?: readonly Doc<"players">[] }
  | { policy: "signing" }
);

/** Rebuild using the workflow's roster membership and write policy. */
export async function rebuildTeamLineup(
  ctx: MutationCtx,
  request: LineupRequest,
): Promise<LineupAssignment[]> {
  const { ownerId, teamId, updatedAt, policy } = request;
  const [ownerRoster, teamRoster] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_ownerId", (range) => range.eq("ownerId", ownerId))
      .collect(),
    policy === "draft"
      ? ctx.db
          .query("players")
          .withIndex("by_gshlTeamId", (range) => range.eq("gshlTeamId", teamId))
          .collect()
      : Promise.resolve([]),
  ]);
  // Explicit rows win over indexed snapshots, including a just-drafted player.
  const storedById = new Map(
    [...ownerRoster, ...teamRoster].map((p) => [String(p._id), p]),
  );
  const rosterById = new Map(storedById);
  for (const player of [
    ...(policy === "draft" ? (request.explicitlyIncludedPlayers ?? []) : []),
  ]) {
    rosterById.set(String(player._id), player);
  }
  const assignments = storedLineup(
    [...rosterById.values()].filter((p) => p.isActive),
    request.rosterSpots,
  );
  for (const assignment of assignments) {
    const player = rosterById.get(assignment.playerId);
    if (!player) continue;
    const stored = storedById.get(assignment.playerId) ?? player;
    if (
      stored.lineupPos === assignment.lineupPos &&
      (policy !== "signing" || stored.gshlTeamId === teamId)
    )
      continue;
    await ctx.db.patch(player._id, {
      ...(policy === "signing" ? { gshlTeamId: teamId } : {}),
      lineupPos: assignment.lineupPos,
      updatedAt,
    });
  }
  return assignments;
}
