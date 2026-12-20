"use client";

import { useMemo, useState } from "react";
import { useSeasons, useTeams } from "@gshl-hooks";
import { useRecentTrades } from "../main/useTrades";
import { useTradeValues } from "./useTradeValues";
import {
  evaluateRecordedTrade,
  evaluateTradeSides,
  type EvaluatedTrade,
} from "@gshl-utils/features/trade-evaluation";
import type { AdminAssetFilterScope } from "@gshl-lib/types/trades";
import type { TradeAsset } from "@gshl-utils/features/trade-values";

export function useAdminTradeEvaluator() {
  const seasons = useSeasons({ orderBy: { year: "asc" } });
  const activeSeason = useMemo(
    () =>
      seasons.data.find((s) => s.isActive) ??
      seasons.data.filter((s) => !s.nhlOnly).at(-1),
    [seasons.data],
  );
  const seasonTeams = useTeams({
    seasonId: activeSeason?.id,
    enabled: Boolean(activeSeason?.id),
  });
  const recentTradesQuery = useRecentTrades(activeSeason?.id, 25);
  const tradeValues = useTradeValues();

  const [franchiseIds, setFranchiseIds] = useState<[string, string]>(["", ""]);
  const [receivedIds, setReceivedIds] = useState<[string[], string[]]>([[], []]);
  const [scopes, setScopes] = useState<
    [AdminAssetFilterScope, AdminAssetFilterScope]
  >(["all", "all"]);
  const [queries, setQueries] = useState<[string, string]>(["", ""]);

  const assetById = useMemo(
    () => new Map(tradeValues.assets.map((asset) => [asset.id, asset])),
    [tradeValues.assets],
  );

  const franchiseByTeamId = useMemo(
    () => new Map(seasonTeams.data.map((team) => [team.id, team.franchiseId])),
    [seasonTeams.data],
  );

  const franchiseNameById = useMemo(
    () =>
      new Map(tradeValues.franchises.map((franchise) => [franchise.id, franchise.name])),
    [tradeValues.franchises],
  );

  const evaluatedRecentTrades = useMemo<EvaluatedTrade[]>(() => {
    if (!recentTradesQuery) return [];
    return recentTradesQuery.map((trade) =>
      evaluateRecordedTrade(trade, assetById),
    );
  }, [recentTradesQuery, assetById]);

  const usedAssetIds = useMemo(
    () => new Set([...receivedIds[0], ...receivedIds[1]]),
    [receivedIds],
  );

  const customEvaluation = useMemo(() => {
    const resolveList = (ids: string[]): TradeAsset[] =>
      ids.flatMap((id) => {
        const asset = assetById.get(id);
        return asset ? [asset] : [];
      });
    return evaluateTradeSides(
      {
        teamId: franchiseIds[0] || "side-a",
        teamName: franchiseNameById.get(franchiseIds[0]) ?? "Team A",
        received: resolveList(receivedIds[0]),
      },
      {
        teamId: franchiseIds[1] || "side-b",
        teamName: franchiseNameById.get(franchiseIds[1]) ?? "Team B",
        received: resolveList(receivedIds[1]),
      },
    );
  }, [assetById, franchiseIds, franchiseNameById, receivedIds]);

  const draftYears = useMemo(
    () =>
      [tradeValues.season, tradeValues.following].flatMap((s) =>
        s ? [s.startDate.slice(0, 4)] : [],
      ),
    [tradeValues.season, tradeValues.following],
  );

  function setFranchise(side: 0 | 1, franchiseId: string) {
    setFranchiseIds((current) =>
      side === 0 ? [franchiseId, current[1]] : [current[0], franchiseId],
    );
  }

  function setScope(side: 0 | 1, scope: AdminAssetFilterScope) {
    setScopes((current) =>
      side === 0 ? [scope, current[1]] : [current[0], scope],
    );
  }

  function setQuery(side: 0 | 1, query: string) {
    setQueries((current) =>
      side === 0 ? [query, current[1]] : [current[0], query],
    );
  }

  function addAsset(side: 0 | 1, assetId: string) {
    const asset = assetById.get(assetId);
    if (!asset || asset.unpriced || usedAssetIds.has(assetId)) return;
    setReceivedIds((current) =>
      side === 0
        ? [[...current[0], assetId], current[1]]
        : [current[0], [...current[1], assetId]],
    );
  }

  function removeAsset(side: 0 | 1, assetId: string) {
    setReceivedIds((current) =>
      side === 0
        ? [current[0].filter((id) => id !== assetId), current[1]]
        : [current[0], current[1].filter((id) => id !== assetId)],
    );
  }

  function resetCustom() {
    setReceivedIds([[], []]);
    setQueries(["", ""]);
  }

  function loadRecordedTrade(trade: EvaluatedTrade) {
    const fA = franchiseByTeamId.get(trade.sideA.teamId) ?? "";
    const fB = franchiseByTeamId.get(trade.sideB.teamId) ?? "";
    setFranchiseIds([fA, fB]);
    setReceivedIds([
      trade.sideA.received
        .filter((asset) => !asset.unpriced && assetById.has(asset.id))
        .map((asset) => asset.id),
      trade.sideB.received
        .filter((asset) => !asset.unpriced && assetById.has(asset.id))
        .map((asset) => asset.id),
    ]);
    setScopes(["all", "all"]);
    setQueries(["", ""]);
  }

  function availableAssetsForSide(side: 0 | 1): TradeAsset[] {
    const franchiseId = franchiseIds[side];
    const scope = scopes[side];
    const search = queries[side].trim().toLowerCase();
    return tradeValues.assets.filter((asset) => {
      if (usedAssetIds.has(asset.id)) return false;
      if (
        scope === "receiving" &&
        franchiseId &&
        tradeValues.franchiseByAsset.get(asset.id) !== franchiseId
      ) {
        return false;
      }
      if (search) {
        const ownerFranchiseId = tradeValues.franchiseByAsset.get(asset.id);
        const ownerName = ownerFranchiseId
          ? (franchiseNameById.get(ownerFranchiseId) ?? "")
          : "";
        const haystack =
          `${asset.label} ${asset.detail} ${ownerName}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }

  return {
    activeSeason,
    draftSeason: tradeValues.season,
    followingDraftSeason: tradeValues.following,
    draftYears,
    awaitingFirstPicks: tradeValues.awaitingFirstPicks,
    awaitingPicks: tradeValues.awaitingPicks,
    franchises: tradeValues.franchises,
    franchiseNameById,
    franchiseByAsset: tradeValues.franchiseByAsset,
    contractedAssetIds: tradeValues.contractedAssetIds,
    evaluatedRecentTrades,
    recentTradesLoading:
      Boolean(activeSeason?.id) && recentTradesQuery === undefined,
    loading:
      seasons.isLoading ||
      seasonTeams.isLoading ||
      tradeValues.loading,
    hasAssets: tradeValues.assets.length > 0,
    franchiseIds,
    scopes,
    queries,
    customEvaluation,
    setFranchise,
    setScope,
    setQuery,
    addAsset,
    removeAsset,
    resetCustom,
    loadRecordedTrade,
    availableAssetsForSide,
  };
}
