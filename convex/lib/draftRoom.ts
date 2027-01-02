import { toUtcTimestamp } from "./timestamps";
import type { Doc, Id } from "../_generated/dataModel";
import type { DraftHubTeamSummary, DraftPick } from "../../src/lib/types";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  getDraftPickClockMs,
  resolveDraftClockState,
} from "../../src/lib/utils/features/draft-hub";
import { type requireActiveUser, requireOwnerOrCommissioner } from "./auth";
import { nextDraftMode } from "./draftMode";
import { contractCoversDraft } from "../../src/lib/utils/domain/contracts";
import { rebuildTeamLineup } from "./teamLineup";
import { emitNotification } from "./notificationEvents";
import { scheduleAfter } from "./scheduling";
import { internal } from "../_generated/api";
import { syncPlayers } from "./storedLists";

function toDate(value: unknown, fallback: number): Date {
  return new Date(toUtcTimestamp(value) ?? fallback);
}

function toIsoTimestamp(value: unknown): string | null {
  const timestamp = toUtcTimestamp(value);
  return timestamp === null ? null : new Date(timestamp).toISOString();
}

export function toDraftPick(row: Doc<"draftPicks">): DraftPick {
  return {
    id: String(row._id),
    seasonId: String(row.seasonId),
    gshlTeamId: String(row.gshlTeamId ?? ""),
    originalTeamId: row.originalTeamId ? String(row.originalTeamId) : null,
    round: String(row.round ?? ""),
    pick: String(row.pick ?? ""),
    playerId: row.playerId ? String(row.playerId) : null,
    onClockStartedAt: toIsoTimestamp(row.onClockStartedAt),
    onClockExpiresAt: toIsoTimestamp(row.onClockExpiresAt),
    onClockEndedAt: toIsoTimestamp(row.onClockEndedAt),
    isTraded: row.isTraded,
    isSigning: row.isSigning,
    createdAt: toDate(row.createdAt, row._creationTime),
    updatedAt: toDate(row.updatedAt, row._creationTime),
  };
}

export function compareRows(
  left: Doc<"draftPicks">,
  right: Doc<"draftPicks">,
): number {
  return (
    Number(left.round ?? 0) - Number(right.round ?? 0) ||
    Number(left.pick ?? 0) - Number(right.pick ?? 0)
  );
}

export async function notificationClock(
  ctx: QueryCtx | MutationCtx,
  seasonId: Id<"seasons">,
) {
  const season = await ctx.db.get(seasonId);
  const rows = await ctx.db
    .query("draftPicks")
    .withIndex("by_seasonId_round_pick", (q) => q.eq("seasonId", seasonId))
    .collect();
  return resolveDraftClockState(
    [...rows].sort(compareRows).map(toDraftPick),
    toUtcTimestamp(season?.draftStartAt),
    new Date(),
  );
}

export async function loadTeamSummaries(
  ctx: Parameters<typeof requireActiveUser>[0],
  seasonId: Id<"seasons">,
): Promise<Map<string, DraftHubTeamSummary>> {
  const teams = await ctx.db
    .query("teams")
    .withIndex("by_seasonId", (range) => range.eq("seasonId", seasonId))
    .collect();
  const entries = await Promise.all(
    teams.map(async (team) => {
      const franchise = await ctx.db.get(team.franchiseId);
      const summary: DraftHubTeamSummary = {
        id: String(team._id),
        franchiseId: String(team.franchiseId),
        ownerId: franchise ? String(franchise.ownerId) : null,
        name: String(franchise?.name ?? "Unknown team"),
        abbr: String(franchise?.abbr ?? ""),
        logoUrl: franchise?.logoUrl ?? null,
        draftAuto: team.draftAuto ?? false,
      };
      return [String(team._id), summary] as const;
    }),
  );
  return new Map(entries);
}

function parseTime(value: unknown): number | null {
  return toUtcTimestamp(value);
}

export async function completePick(
  ctx: MutationCtx,
  args: {
    seasonId: Id<"seasons">;
    pickId: Id<"draftPicks">;
    playerId: Id<"players">;
  },
  automatic?: "timeout" | "auto",
) {
  const user = automatic ? null : await requireOwnerOrCommissioner(ctx);
  const [season, pickRows, player] = await Promise.all([
    ctx.db.get(args.seasonId),
    ctx.db
      .query("draftPicks")
      .withIndex("by_seasonId_round_pick", (range) =>
        range.eq("seasonId", args.seasonId),
      )
      .collect(),
    ctx.db.get(args.playerId),
  ]);
  if (!season) throw new Error("Draft season not found");
  if (!player) throw new Error("Player not found");

  const orderedRows = [...pickRows].sort(compareRows);
  const activeRow =
    orderedRows.find((pick) => !pick.isSigning && !pick.playerId) ?? null;
  if (!activeRow) throw new Error("The draft is complete");
  if (activeRow._id !== args.pickId) {
    throw new Error("That pick is no longer on the clock");
  }

  const now = new Date();
  const nowTimestamp = now.getTime();
  const clock = resolveDraftClockState(
    orderedRows.map(toDraftPick),
    toUtcTimestamp(season.draftStartAt),
    now,
  );
  if (clock.status === "upcoming") {
    throw new Error("The draft has not started");
  }
  if (clock.status !== "on_clock" && clock.status !== "commissioner_required") {
    throw new Error("The active draft clock is unavailable");
  }

  if (!activeRow.gshlTeamId) {
    throw new Error("The active pick does not have a team");
  }
  const activeTeam = await ctx.db.get(activeRow.gshlTeamId);
  const franchise = activeTeam
    ? await ctx.db.get(activeTeam.franchiseId)
    : null;
  if (!activeTeam || !franchise) {
    throw new Error("The active pick team could not be resolved");
  }

  const isCommissioner = user?.role === "commissioner";
  if (
    !automatic &&
    !isCommissioner &&
    (!user?.ownerId || user.ownerId !== franchise.ownerId)
  ) {
    throw new Error("Only the on-the-clock owner can make this pick");
  }
  if (
    clock.status === "commissioner_required" &&
    !isCommissioner &&
    !automatic
  ) {
    throw new Error("The clock expired; a commissioner must make this pick");
  }

  if (!automatic && activeTeam.draftAuto)
    throw new Error("Switch this team to Live before making a pick");
  await ctx.db.patch(
    activeTeam._id,
    nextDraftMode(activeTeam, automatic === "timeout"),
  );

  if (!player.isActive) {
    throw new Error("That player is not draft eligible");
  }
  if (
    orderedRows.some(
      (pick) => pick.playerId === args.playerId && pick._id !== activeRow._id,
    )
  ) {
    throw new Error("That player has already been drafted");
  }

  const draftDate = parseTime(season.startDate);
  if (draftDate === null) {
    throw new Error("The draft season start date is invalid");
  }
  const playerContracts = await ctx.db
    .query("contracts")
    .withIndex("by_playerId", (range) => range.eq("playerId", args.playerId))
    .collect();
  if (
    playerContracts.some((contract) => contractCoversDraft(contract, draftDate))
  ) {
    throw new Error("That player already has a contract for this season");
  }

  await ctx.db.patch(player._id, {
    ownerId: franchise.ownerId,
    gshlTeamId: activeTeam._id,
    isSignable: false,
    isResignable: null,
    lineupPos: null,
    updatedAt: nowTimestamp,
  });

  const draftedPlayerRow: Doc<"players"> = {
    ...player,
    ownerId: franchise.ownerId,
    gshlTeamId: activeTeam._id,
    isSignable: false,
    isResignable: null,
    lineupPos: null,
    updatedAt: nowTimestamp,
  };
  const lineupAssignments = await rebuildTeamLineup(ctx, {
    policy: "draft",
    ownerId: franchise.ownerId,
    teamId: activeTeam._id,
    updatedAt: nowTimestamp,
    explicitlyIncludedPlayers: [draftedPlayerRow],
  });
  const draftedPlayerAssignment = lineupAssignments.find(
    (assignment) => assignment.playerId === String(player._id),
  );
  if (!draftedPlayerAssignment) {
    throw new Error("The drafted player could not be placed in the lineup");
  }
  await syncPlayers(ctx, [player._id]);

  await ctx.db.patch(activeRow._id, {
    playerId: args.playerId,
    onClockStartedAt:
      toUtcTimestamp(activeRow.onClockStartedAt) ??
      toUtcTimestamp(clock.clockStartedAt) ??
      nowTimestamp,
    onClockExpiresAt:
      toUtcTimestamp(activeRow.onClockExpiresAt) ??
      toUtcTimestamp(clock.clockExpiresAt) ??
      nowTimestamp + getDraftPickClockMs(activeRow.round),
    onClockEndedAt: nowTimestamp,
    isSigning: false,
    updatedAt: nowTimestamp,
  });

  const nextPick =
    orderedRows.find(
      (pick) => pick._id !== activeRow._id && !pick.isSigning && !pick.playerId,
    ) ?? null;
  if (nextPick) {
    await ctx.db.patch(nextPick._id, {
      onClockStartedAt: nowTimestamp,
      onClockExpiresAt: nowTimestamp + getDraftPickClockMs(nextPick.round),
      onClockEndedAt: null,
      updatedAt: nowTimestamp,
    });
  }

  await emitNotification(ctx, {
    key: `pick:${activeRow._id}:${nowTimestamp}`,
    category: "draft_pick",
    title: "Pick confirmed",
    body: `Your team selected ${player.fullName}.`,
    href: "/draft/my-team",
    ownerId: franchise.ownerId,
    pickId: activeRow._id,
    clockStartedAt: nowTimestamp,
    expiresAt: nowTimestamp + 3600000,
  });
  await scheduleAfter(ctx, 0, internal.draft.notifyState, {
    seasonId: args.seasonId,
  });
  return {
    completedPickId: String(activeRow._id),
    nextPickId: nextPick ? String(nextPick._id) : null,
    isComplete: nextPick === null,
    lineupPos: draftedPlayerAssignment.lineupPos,
  };
}
