"use client";

import { useMemo } from "react";
import {
  useContracts,
  useDraftPicks,
  usePlayers,
  useSeasons,
  useWeeks,
} from "@gshl-hooks";
import {
  buildTradeAssets,
  nextProjectedDraft,
} from "@gshl-utils/features/trade-values";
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
  const [issued, laterIssued] = seasons.data.filter(
    (s) =>
      !s.nhlOnly &&
      isPendingTradeDraft(
        s.startDate,
        s.draftStartAt ? Date.parse(s.draftStartAt) : null,
        today,
        Date.now(),
      ),
  );
  const previous = seasons.data
    .filter((s) => !s.nhlOnly && (!issued || s.startDate < issued.startDate))
    .at(-1);
  const season = useMemo(
    () => issued ?? (previous && nextProjectedDraft(previous, today)),
    [issued, previous, today],
  );
  const following = useMemo(
    () => laterIssued ?? (season && nextProjectedDraft(season, today)),
    [laterIssued, season, today],
  );
  const laterPicks = useDraftPicks({
    seasonId: laterIssued?.id,
    enabled: Boolean(laterIssued),
  });
  const picks = useDraftPicks({
    seasonId: issued?.id,
    enabled: Boolean(issued),
  });
  const priorPicks = useDraftPicks({
    seasonId: previous?.id,
    enabled: Boolean(previous && !picks.isLoading && !picks.data.length),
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
  return {
    season,
    following,
    awaitingPicks: Boolean(following && !laterPicks.data.length),
    awaitingFirstPicks: Boolean(season && !picks.data.length),
    assets,
    loading:
      seasons.isLoading ||
      playoffWeeks.isLoading ||
      picks.isLoading ||
      priorPicks.isLoading ||
      laterPicks.isLoading ||
      players.isLoading ||
      contracts.isLoading,
  };
}
