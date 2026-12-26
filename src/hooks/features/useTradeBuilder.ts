"use client";

import { useMemo, useState } from "react";
import type {
  TradeAsset,
  TradeBuilderSide,
  UseTradeBuilderOptions,
} from "@gshl-types";
import {
  buildTradeProposalMessage,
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
}: UseTradeBuilderOptions) {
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
