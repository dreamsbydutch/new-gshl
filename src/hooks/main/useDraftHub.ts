"use client";

import { useMemo } from "react";
import { usePlayersByIds } from "./usePlayer";
import type { PlayerDirectoryEntry, DraftHubPickView } from "@gshl-types";
import { useConvexAuth, useQuery } from "convex/react";
import { HOME_MOCK_DRAFT_PREVIEW_LIMIT } from "@gshl-utils";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  DraftHubStatusData,
  UseDraftHubStateOptions,
  UseDraftHubStatusOptions,
} from "@gshl-types";
import { useDomainMutation } from "./useDomainMutation";

export function useDraftHubStatus(options: UseDraftHubStatusOptions = {}): {
  data: DraftHubStatusData | undefined;
  isLoading: boolean;
} {
  const { seasonId, enabled = true } = options;
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated && Boolean(seasonId);
  const result = useQuery(
    api.draft.status,
    canQuery ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
  return {
    data: result,
    isLoading:
      enabled &&
      Boolean(seasonId) &&
      (isAuthLoading || (isAuthenticated && result === undefined)),
  };
}

export function useDraftHubState(
  options: UseDraftHubStateOptions = {},
  players?: readonly PlayerDirectoryEntry[],
) {
  const { seasonId, enabled = true } = options;
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const canQuery = enabled && isAuthenticated && Boolean(seasonId);
  const result = useQuery(
    api.draft.state,
    canQuery ? { seasonId: seasonId as Id<"seasons"> } : "skip",
  );
  const known = useMemo(
    () => new Map<string, PlayerDirectoryEntry>(players?.map((p) => [p.id, p])),
    [players],
  );
  const missing = useMemo(
    () =>
      players?.length
        ? (result?.picks ?? []).flatMap((p) =>
            p.playerId && !known.has(p.playerId) ? [p.playerId] : [],
          )
        : [],
    [result, known, players],
  );
  const extra = usePlayersByIds(missing);
  const data = useMemo(() => {
    if (!result) return undefined;
    const teams = new Map(result.teams.map((t) => [t.id, t]));
    const fallback = new Map(extra.data.map((p) => [p.id, p]));
    const picks: DraftHubPickView[] = result.picks.map((pick) => {
      const player = pick.playerId
        ? (known.get(pick.playerId) ?? fallback.get(pick.playerId))
        : null;
      return {
        pick,
        team: teams.get(pick.gshlTeamId) ?? null,
        originalTeam: pick.originalTeamId
          ? (teams.get(pick.originalTeamId) ?? null)
          : null,
        player: player
          ? {
              id: player.id,
              fullName: player.fullName,
              nhlPos: player.nhlPos ?? [],
              defenseSides: player.defenseSides,
              nhlTeam: Array.isArray(player.nhlTeam)
                ? player.nhlTeam
                : player.nhlTeam
                  ? [player.nhlTeam]
                  : [],
            }
          : null,
      };
    });
    return { ...result, picks };
  }, [result, known, extra.data]);
  return {
    data,
    isLoading:
      enabled &&
      Boolean(seasonId) &&
      (isAuthLoading || (isAuthenticated && result === undefined)),
  };
}

export function useSubmitDraftPick() {
  return useDomainMutation(
    api.draft.submitPick,
    (args: { seasonId: string; pickId: string; playerId: string }) => ({
      ...args,
      seasonId: args.seasonId as Id<"seasons">,
      pickId: args.pickId as Id<"draftPicks">,
      playerId: args.playerId as Id<"players">,
    }),
  );
}

export function useUndoDraftPick() {
  return useDomainMutation(
    api.draft.undoPick,
    (args: { seasonId: string; pickId: string }) => ({
      ...args,
      seasonId: args.seasonId as Id<"seasons">,
      pickId: args.pickId as Id<"draftPicks">,
    }),
  );
}

export function useSetDraftTeamMode() {
  return useDomainMutation(
    api.draft.setTeamMode,
    (args: { teamId: string; auto: boolean }) => ({
      ...args,
      teamId: args.teamId as Id<"teams">,
    }),
  );
}

export function useMockDraftPreview(seasonId: string) {
  const result = useQuery(
    api.frontend.mockDraftPreview,
    seasonId
      ? {
          seasonId: seasonId as Id<"seasons">,
          take: HOME_MOCK_DRAFT_PREVIEW_LIMIT,
        }
      : "skip",
  );
  return {
    isLoading: Boolean(seasonId) && result === undefined,
    nhlTeams: result?.nhlTeams ?? [],
    projectedDraftPicks: result?.projectedDraftPicks ?? [],
  };
}
