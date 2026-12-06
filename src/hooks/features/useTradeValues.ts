"use client";

import type { DraftPick } from "@gshl-types";
import { useMemo } from "react";
import {
  useAuthSession,
  useFranchises,
  useTeams,
  useContracts,
  useDraftPicks,
  useTeamSeasonStats,
  useMatchups,
  usePlayers,
  useSeasons,
  useWeeks,
} from "@gshl-hooks";
import {
  buildTradeAssets,
  tradeAssetOwnership,
  tradeDraftWindow,
} from "@gshl-utils/features/trade-values";
import {
  projectedFranchiseOrder,
  franchiseDraftInventory,
} from "@gshl-utils/features/projected-franchise-drafts";
import { getTorontoDate } from "@gshl-utils/domain/contracts";

export function useTradeValues() {
  const seasons = useSeasons({ orderBy: { year: "asc" } });
  const today = getTorontoDate();
  const current = seasons.data.find(
    (s) => !s.nhlOnly && s.startDate <= today && today <= s.endDate,
  );
  const { session, status } = useAuthSession();
  const franchises = useFranchises({
    isActive: true,
    orderBy: { name: "asc" },
  });
  const ownFranchise =
    status === "authenticated" && session?.user.status === "active"
      ? franchises.data.find((f) => f.ownerId === session.user.ownerId)?.id
      : undefined;
  const rosterSeason =
    current ??
    seasons.data.filter((s) => !s.nhlOnly && s.startDate <= today).at(-1);
  const rosterTeams = useTeams({
    seasonId: rosterSeason?.id,
    enabled: Boolean(rosterSeason),
  });
  const playoffWeeks = useWeeks({
    seasonId: rosterSeason?.id,
    enabled: Boolean(rosterSeason),
    isPlayoffs: true,
  });
  const { season, following } = tradeDraftWindow(
    seasons.data,
    today,
    Date.now(),
  );
  const firstTeams = useTeams({
    seasonId: season?.id,
    enabled: Boolean(season?.id),
  });
  const laterTeams = useTeams({
    seasonId: following?.id,
    enabled: Boolean(following?.id),
  });
  const laterPicks = useDraftPicks({
    seasonId: following?.id,
    enabled: Boolean(following?.id),
  });
  const picks = useDraftPicks({
    seasonId: season?.id,
    enabled: Boolean(season?.id),
  });
  const standings = useTeamSeasonStats({
    seasonId: rosterSeason?.id,
    seasonType: "RS",
    enabled: Boolean(rosterSeason),
  });
  const matchups = useMatchups({
    seasonId: rosterSeason?.id,
    enabled: Boolean(rosterSeason),
  });
  const players = usePlayers({ isActive: true, enabled: Boolean(season) });
  const contracts = useContracts({ enabled: Boolean(season) });
  const [firstInventory, laterInventory] = useMemo(() => {
    const teams = [...rosterTeams.data, ...firstTeams.data, ...laterTeams.data];
    const baseline = projectedFranchiseOrder(
      franchises.data,
      rosterTeams.data,
      standings.data,
      [],
      [],
    );
    const nextYear = Number(rosterSeason?.startDate.slice(0, 4)) + 1;
    function inventory(draft: typeof season, issued: DraftPick[]) {
      if (!draft) return [];
      const order =
        Number(draft.startDate.slice(0, 4)) === nextYear
          ? projectedFranchiseOrder(
              baseline,
              rosterTeams.data,
              standings.data,
              playoffWeeks.data.map((w) => w.id),
              matchups.data,
            )
          : baseline;
      return franchiseDraftInventory(
        draft.startDate,
        order,
        teams,
        issued,
        contracts.data,
      );
    }
    return [
      inventory(season, picks.data),
      inventory(following, laterPicks.data),
    ] as const;
  }, [
    rosterTeams.data,
    firstTeams.data,
    laterTeams.data,
    franchises.data,
    standings.data,
    matchups.data,
    playoffWeeks.data,
    rosterSeason,
    season,
    following,
    picks.data,
    laterPicks.data,
    contracts.data,
  ]);
  const assets = useMemo(
    () =>
      season
        ? buildTradeAssets(
            season,
            firstInventory,
            players.data,
            contracts.data,
            seasons.data.filter((s) => !s.nhlOnly),
            today,
            following
              ? { season: following, picks: laterInventory }
              : undefined,
            playoffWeeks.data.length
              ? {
                  startDate: playoffWeeks.data[0]!.startDate,
                  endDate: playoffWeeks.data.at(-1)!.endDate,
                }
              : undefined,
          )
        : [],
    [
      season,
      following,
      laterInventory,
      firstInventory,
      players.data,
      contracts.data,
      seasons.data,
      today,
      playoffWeeks.data,
    ],
  );
  const { franchiseByAsset, contractedAssetIds } = useMemo(
    () =>
      tradeAssetOwnership(
        franchises.data,
        [...rosterTeams.data, ...firstTeams.data, ...laterTeams.data],
        players.data,
        contracts.data,
        [...firstInventory, ...laterInventory],
        today,
      ),
    [
      franchises.data,
      rosterTeams.data,
      firstTeams.data,
      laterTeams.data,
      players.data,
      contracts.data,
      firstInventory,
      laterInventory,
      today,
    ],
  );
  return {
    franchises: franchises.data,
    ownFranchise,
    franchiseByAsset,
    contractedAssetIds,
    season,
    following,
    awaitingPicks: laterInventory.some((p) => !p.isSigning && !Number(p.pick)),
    awaitingFirstPicks: firstInventory.some(
      (p) => !p.isSigning && !Number(p.pick),
    ),
    assets,
    loading:
      franchises.isLoading ||
      rosterTeams.isLoading ||
      firstTeams.isLoading ||
      laterTeams.isLoading ||
      seasons.isLoading ||
      playoffWeeks.isLoading ||
      picks.isLoading ||
      standings.isLoading ||
      matchups.isLoading ||
      laterPicks.isLoading ||
      players.isLoading ||
      contracts.isLoading,
  };
}
