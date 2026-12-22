import type { FunctionReturnType } from "convex/server";
import type { api } from "@gshl-convex/_generated/api";

type Market = FunctionReturnType<typeof api.tradeBlock.market>;
export type TradePlayerAsset = Market["listings"][number];
export type TradePickAsset = Market["picks"][number];
export type TradeAsset = TradePlayerAsset | TradePickAsset;
export type TradePartner = Market["partners"][number];
export type TradePartnerAssets = FunctionReturnType<
  typeof api.tradeBlock.partnerAssets
>;
export type TradeBuilderSide = "viewer" | "partner";
export type TradeAssetTab = "players" | "picks";
export type TradeBlockFilterGroup = "all" | "F" | "D" | "G" | "pick";

export interface TradeSideSummary {
  totalCount: number;
  playerCount: number;
  pickCount: number;
  contractedCount: number;
  totalSalary: number;
  totalCapHit: number;
}

export interface TradePlayerSalaryDisplay {
  primary: string;
  termLabel: string | null;
  termClassName: string | null;
  secondary: string | null;
  isContracted: boolean;
}

export interface TradeProposalInput {
  viewerTeamName: string;
  partnerTeamName: string;
  viewerSends: readonly TradeAsset[];
  partnerSends: readonly TradeAsset[];
  message?: string;
}

export type TradeRatingLookup = (
  playerId: string,
  nhlApiId: string | null | undefined,
  fullName: string,
) => { value: number; rank: number; group: "F" | "D" | "G" } | undefined;

export interface UseTradeBuilderOptions {
  partners: readonly TradePartner[];
  viewerTeamName: string;
  viewerAssets: readonly TradeAsset[];
  partnerOwnerId: string;
  onPartnerOwnerIdChange: (ownerId: string) => void;
  partnerData?: TradePartnerAssets | null;
  partnerLoading?: boolean;
  initialTarget?: TradeAsset;
  ratingLookup?: TradeRatingLookup;
}

export interface TradeFormInput {
  seasonId: string;
  teamAId: string;
  teamBId: string;
  effectiveDate: string;
  playerIdsA: string[];
  playerIdsB: string[];
  pickIdsA: string[];
  pickIdsB: string[];
  notes: string;
}
export interface TradeReviewInput extends TradeFormInput {
  requestId: string;
}
export interface TradeSubmission extends TradeReviewInput {
  expectedVersion: string;
}
export interface LeagueTradeSummary {
  id: string;
  date: string;
  teamA: { id: string; name: string; logoUrl: string | null };
  teamB: { id: string; name: string; logoUrl: string | null };
  players: {
    playerId: string;
    playerName: string;
    fromTeamId: string;
    toTeamId: string;
  }[];
  picks: {
    pickId: string;
    label: string;
    fromTeamId: string;
    toTeamId: string;
  }[];
  notes: string;
}
export type AdminAssetFilterScope = "receiving" | "all";

export type TradeProposalStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "cancelled"
  | "expired";

export interface TradeProposalPlayerAsset {
  kind: "player";
  id: string;
  fullName: string;
  posGroup: string;
  nhlPos: string[];
  nhlTeam: string[];
  overallRating: number | null;
  overallRank: number | null;
  isUnderContract: boolean;
  capHit: number | null;
  yearsRemaining: number | null;
  expiryStatus: string | null;
}

export interface TradeProposalPickAsset {
  kind: "pick";
  id: string;
  label: string;
  round: number;
}

export type TradeProposalAssetDetail =
  | TradeProposalPlayerAsset
  | TradeProposalPickAsset;

export interface TradeProposalItem {
  id: string;
  seasonId: string;
  direction: "incoming" | "outgoing";
  proposerOwnerId: string;
  recipientOwnerId: string;
  proposerTeamName: string;
  recipientTeamName: string;
  proposerTeamLogoUrl: string | null;
  recipientTeamLogoUrl: string | null;
  proposerPlayerIds: string[];
  recipientPlayerIds: string[];
  proposerPickIds: string[];
  recipientPickIds: string[];
  proposerAssetsSummary: string[];
  recipientAssetsSummary: string[];
  proposerAssets: TradeProposalAssetDetail[];
  recipientAssets: TradeProposalAssetDetail[];
  proposerSalaryTotal: number;
  recipientSalaryTotal: number;
  note: string;
  responseNote: string | null;
  status: TradeProposalStatus;
  tradeId: string | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

export interface TradeProposalsResponse {
  incoming: TradeProposalItem[];
  outgoing: TradeProposalItem[];
  recent: TradeProposalItem[];
}

export type TradeDraftHandoff =
  | { kind: "target"; asset: TradeAsset; nonce: number }
  | { kind: "counter"; proposal: TradeProposalItem; nonce: number };
