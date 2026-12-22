"use client";

import { useMemo } from "react";
import type { Season } from "@gshl-types";
import { selectOwnerContracts } from "@gshl-utils";
import { buildTeamMarketSnapshot } from "@gshl-utils/features/team-market-snapshot";
import { useContracts } from "../main/useContract";
import { usePlayers } from "../main/usePlayer";

export function useTeamMarketSnapshot({
  ownerId,
  seasons,
  baseSeason,
  enabled = true,
}: {
  ownerId?: string | null;
  seasons: readonly Season[];
  baseSeason?: Season | null;
  enabled?: boolean;
}) {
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
    isLoading:
      canQuery && (playersQuery.isLoading || contractsQuery.isLoading),
  };
}
