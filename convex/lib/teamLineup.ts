import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type {
  LineupAssignment,
  LineupCandidate,
  RosterPosition as RosterPositionType,
} from "../../src/lib/types";
import { generateLineupAssignments } from "../../src/lib/utils/features/draft-admin";
import { RosterPosition } from "../../src/lib/utils/domain/constants";

function toRosterPosition(value: unknown): RosterPositionType | null {
  if (value === "IR+" || value === "IL+") return RosterPosition.IRplus;
  if (value === "UTIL") return RosterPosition.Util;
  return Object.values(RosterPosition).includes(value as RosterPositionType)
    ? (value as RosterPositionType)
    : null;
}

export function toLineupCandidate(player: Doc<"players">): LineupCandidate {
  // Unknown ratings stay null; the assignment algorithm scores them as zero.
  const rating =
    player.overallRating == null ? null : Number(player.overallRating);
  return {
    id: String(player._id),
    nhlPos: (player.nhlPos ?? [])
      .map(toRosterPosition)
      .filter((position): position is RosterPositionType => position !== null),
    lineupPos: toRosterPosition(player.lineupPos),
    overallRating: Number.isFinite(rating) ? rating : null,
  };
}

type LineupRequest = {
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
  const explicitIds = new Set(
    policy === "draft"
      ? request.explicitlyIncludedPlayers?.map((p) => String(p._id))
      : [],
  );
  // Explicit rows win over indexed snapshots, including a just-drafted player.
  const rosterById = new Map<string, Doc<"players">>();
  for (const player of [
    ...ownerRoster,
    ...teamRoster,
    ...(policy === "draft" ? (request.explicitlyIncludedPlayers ?? []) : []),
  ]) {
    rosterById.set(String(player._id), player);
  }
  const seasonId = (await ctx.db.get(teamId))?.seasonId;
  const active = [...rosterById.values()].filter((player) => player.isActive);
  const candidates = await Promise.all(
    active.map(async (player) => {
      // Use the latest Yahoo capture in this season for roster rebuilds.
      // Draft projections may precede the first Yahoo roster of the season.
      const day = seasonId
        ? await ctx.db
            .query("playerDayStatLines")
            .withIndex("by_seasonId_playerId_date", (q) =>
              q.eq("seasonId", seasonId).eq("playerId", player._id),
            )
            .order("desc")
            .first()
        : null;
      return toLineupCandidate(
        day?.nhlPos?.length ? { ...player, nhlPos: day.nhlPos } : player,
      );
    }),
  );
  const assignments = generateLineupAssignments(candidates);
  for (const assignment of assignments) {
    const player = rosterById.get(assignment.playerId);
    if (!player) continue;
    if (
      !explicitIds.has(assignment.playerId) &&
      player.lineupPos === assignment.lineupPos &&
      (policy !== "signing" || player.gshlTeamId === teamId)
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
