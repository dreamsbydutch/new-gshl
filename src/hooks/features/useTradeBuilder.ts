"use client";

import { useMemo, useState } from "react";
import type {
  TradeAsset,
  TradeAssetTab,
  TradeBuilderSide,
  UseTradeBuilderOptions,
} from "@gshl-lib/types/trades";
import {
  buildTradeProposalMessage,
  filterTradeAssets,
  isTradePick,
  isTradePlayer,
  type playerSortOptions,
  sortTradePlayers,
  summarizeTradeSide,
  tradeAssetId,
} from "@gshl-utils/features/trade-block";

export function useTradeBuilder({
  partners,
  viewerTeamName,
  viewerAssets,
  partnerOwnerId,
  onPartnerOwnerIdChange,
  partnerData,
  partnerLoading = false,
  initialTarget,
  ratingLookup,
}: UseTradeBuilderOptions) {
  const [activeSide, setActiveSide] = useState<TradeBuilderSide>(
    initialTarget ? "viewer" : "partner",
  );
  const [tab, setTab] = useState<TradeAssetTab>("players");
  const [sort, setSort] = useState<keyof typeof playerSortOptions>("overall");
  const [search, setSearch] = useState("");
  const [viewerSelectedIds, setViewerSelectedIds] = useState<string[]>([]);
  const [partnerSelectedIds, setPartnerSelectedIds] = useState<string[]>(
    initialTarget ? [tradeAssetId(initialTarget)] : [],
  );
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const partnerAssets = useMemo<TradeAsset[]>(() => {
    if (partnerData) {
      return [...partnerData.players, ...partnerData.picks];
    }
    if (initialTarget?.ownerId === partnerOwnerId) {
      return [initialTarget];
    }
    return [];
  }, [initialTarget, partnerData, partnerOwnerId]);

  const partnerTeamName = useMemo(() => {
    if (partnerData?.team.name) return partnerData.team.name;
    const match = partners.find(
      (partner) => partner.ownerId === partnerOwnerId,
    );
    if (match?.team.name) return match.team.name;
    if (initialTarget?.ownerId === partnerOwnerId) {
      return initialTarget.team.name;
    }
    return "Trade partner";
  }, [initialTarget, partnerData, partnerOwnerId, partners]);

  const viewerSelected = useMemo(
    () =>
      viewerAssets.filter((asset) =>
        viewerSelectedIds.includes(tradeAssetId(asset)),
      ),
    [viewerAssets, viewerSelectedIds],
  );

  const partnerSelected = useMemo(
    () =>
      partnerAssets.filter((asset) =>
        partnerSelectedIds.includes(tradeAssetId(asset)),
      ),
    [partnerAssets, partnerSelectedIds],
  );

  const viewerSummary = useMemo(
    () => summarizeTradeSide(viewerSelected),
    [viewerSelected],
  );
  const partnerSummary = useMemo(
    () => summarizeTradeSide(partnerSelected),
    [partnerSelected],
  );

  const sideAssets = activeSide === "viewer" ? viewerAssets : partnerAssets;
  const activeCounts = useMemo(
    () => ({
      players: sideAssets.filter(isTradePlayer).length,
      picks: sideAssets.filter(isTradePick).length,
    }),
    [sideAssets],
  );

  const visibleAssets = useMemo<TradeAsset[]>(() => {
    const filtered = filterTradeAssets(sideAssets, {
      query: search,
      group: tab === "picks" ? "pick" : "all",
    });
    if (tab === "players") {
      return sortTradePlayers(
        filtered.filter(isTradePlayer),
        sort,
        ratingLookup,
      );
    }
    return filtered.filter(isTradePick);
  }, [ratingLookup, search, sideAssets, sort, tab]);

  const canReview =
    Boolean(partnerOwnerId) &&
    !partnerLoading &&
    viewerSelected.length > 0 &&
    partnerSelected.length > 0;

  const proposal = useMemo(
    () =>
      canReview
        ? buildTradeProposalMessage({
            viewerTeamName,
            partnerTeamName,
            viewerSends: viewerSelected,
            partnerSends: partnerSelected,
            message,
          })
        : "",
    [
      canReview,
      message,
      partnerSelected,
      partnerTeamName,
      viewerSelected,
      viewerTeamName,
    ],
  );

  function selectPartner(nextOwnerId: string) {
    if (nextOwnerId === partnerOwnerId) return;
    onPartnerOwnerIdChange(nextOwnerId);
    setPartnerSelectedIds([]);
    setActiveSide("partner");
    setSearch("");
    setReview(false);
    setCopied(false);
    setError("");
  }

  function toggleAsset(side: TradeBuilderSide, id: string) {
    const updater =
      side === "viewer" ? setViewerSelectedIds : setPartnerSelectedIds;
    updater((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
    setCopied(false);
    setError("");
  }

  function removeAsset(side: TradeBuilderSide, id: string) {
    const updater =
      side === "viewer" ? setViewerSelectedIds : setPartnerSelectedIds;
    updater((current) => current.filter((item) => item !== id));
    setCopied(false);
    setError("");
  }

  function clearDeal() {
    setViewerSelectedIds([]);
    setPartnerSelectedIds([]);
    setMessage("");
    setReview(false);
    setCopied(false);
    setError("");
  }

  function loadDeal(input: {
    partnerOwnerId: string;
    viewerAssetIds: readonly string[];
    partnerAssetIds: readonly string[];
    message?: string;
  }) {
    onPartnerOwnerIdChange(input.partnerOwnerId);
    setViewerSelectedIds([...input.viewerAssetIds]);
    setPartnerSelectedIds([...input.partnerAssetIds]);
    setMessage(input.message ?? "");
    setReview(false);
    setCopied(false);
    setError("");
  }

  function updateMessage(value: string) {
    setMessage(value);
    setCopied(false);
    setError("");
  }

  async function copyProposal() {
    if (!proposal) return;
    try {
      await navigator.clipboard.writeText(proposal);
      setCopied(true);
      setError("");
    } catch {
      setError("Clipboard unavailable. Try sharing through WhatsApp.");
    }
  }

  return {
    partnerOwnerId,
    partnerTeamName,
    partnerAssets,
    viewerTeamName,
    partnerLoading,
    activeSide,
    setActiveSide,
    tab,
    setTab,
    sort,
    setSort,
    search,
    setSearch,
    activeCounts,
    visibleAssets,
    viewerSelectedIds,
    partnerSelectedIds,
    viewerSelected,
    partnerSelected,
    viewerSummary,
    partnerSummary,
    canReview,
    review,
    setReview,
    message,
    setMessage: updateMessage,
    proposal,
    copied,
    error,
    selectPartner,
    toggleAsset,
    removeAsset,
    clearDeal,
    loadDeal,
    copyProposal,
  };
}
