"use client";

import { useMemo } from "react";

import { selectOwnerContracts } from "@gshl-utils";
import { buildTeamMarketSnapshot } from "@gshl-utils/features/team-market-snapshot";
import { useContracts } from "../main/useContract";
import { usePlayers } from "../main/usePlayer";
import type { UseTeamMarketSnapshotOptions } from "@gshl-lib/types/hook-feature-options";

export function useTeamMarketSnapshot({
  ownerId,
  seasons,
  baseSeason,
  enabled = true,
}: UseTeamMarketSnapshotOptions) {
  const canQuery = enabled && Boolean(ownerId);
  const playersQuery = usePlayers({
    ownerId: ownerId ?? undefined,
    enabled: canQuery,
  });
  const contractsQuery = useContracts({
    filters: ownerId ? { ownerIds: ownerId } : undefined,
    enabled: canQuery,
  });
  const ownerContracts = useMemo(
    () => selectOwnerContracts(contractsQuery.data, ownerId ?? null),
    [contractsQuery.data, ownerId],
  );
  const snapshot = useMemo(
    () =>
      canQuery
        ? buildTeamMarketSnapshot({
            players: playersQuery.data,
            contracts: ownerContracts,
            seasons,
            baseSeason,
          })
        : null,
    [baseSeason, canQuery, ownerContracts, playersQuery.data, seasons],
  );

  return {
    snapshot,
    isLoading: canQuery && (playersQuery.isLoading || contractsQuery.isLoading),
  };
}
