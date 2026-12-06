"use client";

import { useMemo } from "react";
import {
  useContracts,
  useDraftPicks,
  usePlayers,
  useSeasons,
  useWeeks,
} from "@gshl-hooks";
import { buildTradeAssets } from "@gshl-utils/features/trade-values";
import {
  getTorontoDate,
  isPendingTradeDraft,
} from "@gshl-utils/domain/contracts";

export function useTradeValues() {
  const seasons = useSeasons({ orderBy: { year: "asc" } });
  const today = getTorontoDate();
  const current = seasons.data.find(
    (s) => !s.nhlOnly && s.startDate <= today && today <= s.endDate,
  );
  const playoffWeeks = useWeeks({
    seasonId: current?.id,
    enabled: Boolean(current),
    isPlayoffs: true,
  });
  const [season, following] = seasons.data.filter(
    (s) =>
      !s.nhlOnly &&
      isPendingTradeDraft(
        s.startDate,
        s.draftStartAt ? Date.parse(s.draftStartAt) : null,
        today,
        Date.now(),
      ),
  );
  const laterPicks = useDraftPicks({
    seasonId: following?.id,
    enabled: Boolean(following),
  });
  const picks = useDraftPicks({
    seasonId: season?.id,
    enabled: Boolean(season),
  });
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
    ],
  );
  return {
    season,
    following,
    awaitingPicks: Boolean(following && !laterPicks.data.length),
    assets,
    loading:
      seasons.isLoading ||
      playoffWeeks.isLoading ||
      picks.isLoading ||
      laterPicks.isLoading ||
      players.isLoading ||
      contracts.isLoading,
  };
}
