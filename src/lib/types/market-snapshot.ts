import type { PlayerPosition, PlayerPositionGroup } from "./enums";

export type MarketPositionSlot = PlayerPosition;

export interface MarketCapSeasonProjection {
  year: number;
  label: string;
  committed: number;
  activeCap: number;
  buyoutCap: number;
  remaining: number;
  signedCount: number;
  utilizationPct: number;
  overCap: boolean;
}

export interface MarketPositionPlayer {
  id: string;
  fullName: string;
  currentRating: number | null;
  currentRank: number | null;
  isUnderContract: boolean;
  expiryStatus: string | null;
}

export interface MarketPositionGroup {
  slot: MarketPositionSlot;
  filterGroup: PlayerPositionGroup;
  label: string;
  targetStarters: number;
  playerCount: number;
  ratedStarters: number;
  averageStarterRating: number | null;
  status: "strong" | "solid" | "thin" | "hole";
  players: MarketPositionPlayer[];
}

export interface TeamMarketSnapshotData {
  capSeasons: MarketCapSeasonProjection[];
  positions: MarketPositionGroup[];
  totalRosterCount: number;
  contractedCount: number;
}

export interface TradeCapImpactSeason {
  year: number;
  label: string;
  beforeRemaining: number;
  afterRemaining: number;
  delta: number;
  overCap: boolean;
}
