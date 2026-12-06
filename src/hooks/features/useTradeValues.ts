"use client";

import { useMemo } from "react";
import {
  useAuthSession,
  useFranchises,
  useTeams,
  useContracts,
  useDraftPicks,
  useDraftTemplate,
  usePlayers,
  useSeasons,
  useWeeks,
} from "@gshl-hooks";
import {
  buildTradeAssets,
  tradeAssetOwnership,
  tradeDraftWindow,
} from "@gshl-utils/features/trade-values";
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
    seasonId: current?.id,
    enabled: Boolean(current),
    isPlayoffs: true,
  });
  const { season, following, history } = tradeDraftWindow(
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
  const priorPicks = useDraftTemplate(
    !picks.isLoading && !picks.data.length ? history : [],
  );
  const players = usePlayers({ isActive: true, enabled: Boolean(season) });
  const contracts = useContracts({ enabled: Boolean(season) });
  const assets = useMemo(
    () =>
      season
        ? buildTradeAssets(
            season,
            picks.data,
            players.data,
            contracts.data,
            seasons.data.filter((s) => !s.nhlOnly),
            today,
            following
              ? { season: following, picks: laterPicks.data }
              : undefined,
            playoffWeeks.data.length
              ? {
                  startDate: playoffWeeks.data[0]!.startDate,
                  endDate: playoffWeeks.data.at(-1)!.endDate,
                }
              : undefined,
            picks.data.length ? picks.data : priorPicks.data,
          )
        : [],
    [
      season,
      following,
      laterPicks.data,
      picks.data,
      players.data,
      contracts.data,
      seasons.data,
      today,
      playoffWeeks.data,
      priorPicks.data,
    ],
  );
  const { franchiseByAsset, contractedAssetIds } = useMemo(
    () =>
      tradeAssetOwnership(
        franchises.data,
        [...rosterTeams.data, ...firstTeams.data, ...laterTeams.data],
        players.data,
        contracts.data,
        [...picks.data, ...laterPicks.data],
        today,
      ),
    [
      franchises.data,
      rosterTeams.data,
      firstTeams.data,
      laterTeams.data,
      players.data,
      contracts.data,
      picks.data,
      laterPicks.data,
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
    awaitingPicks: Boolean(following && !laterPicks.data.length),
    awaitingFirstPicks: Boolean(season && !picks.data.length),
    assets,
    loading:
      franchises.isLoading ||
      rosterTeams.isLoading ||
      firstTeams.isLoading ||
      laterTeams.isLoading ||
      seasons.isLoading ||
      playoffWeeks.isLoading ||
      picks.isLoading ||
      priorPicks.isLoading ||
      laterPicks.isLoading ||
      players.isLoading ||
      contracts.isLoading,
  };
}
