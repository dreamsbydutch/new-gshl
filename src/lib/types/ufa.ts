import type { ContractLength } from "./contracts";
import type {
  Contract,
  Franchise,
  GSHLTeam,
  NHLTeam,
  Player,
  PlayerNHLStatLine,
  Season,
} from "./database";

export interface UfaStatView {
  GP?: string;
  G?: string;
  A?: string;
  P?: string;
  PM?: string;
  PIM?: string;
  PPP?: string;
  SOG?: string;
  HIT?: string;
  BLK?: string;
  W?: string;
  GA?: string;
  GAA?: string;
  SV?: string;
  SA?: string;
  SVP?: string;
  SO?: string;
  QS?: string;
  RBS?: string;
}

export interface UfaFreeAgentView {
  id: string;
  fullName: string;
  nhlTeam: string;
  nhlTeamLogoUrl: string | null;
  positions: string[];
  displayPositions: string[];
  positionGroup: string;
  salary: number;
  nextContractExpiryStatus: "RFA" | "UFA";
  seasonRating: number;
  overallRating: number;
  overallRank?: number;
  stats: UfaStatView | null;
  affordableTerms: ContractLength[];
  existingOffer: { years: number; status: string } | null;
  canOffer: boolean;
  disabledReason: string | null;
}

export interface UfaOfferView {
  id: string;
  franchiseName: string;
  franchiseLogoUrl: string | null;
  years: number;
  salary: number;
  probability: number;
}

export interface UfaOfferGroupView {
  id: string;
  deadlineAt: number;
  player: UfaFreeAgentView | undefined;
  offers: UfaOfferView[];
}

export interface UfaPendingOfferView {
  id: string;
  playerId: string;
  playerName: string;
  seasonId: string;
  contractLength: number;
  salary: number;
  deadlineAt: number;
  groupStatus: string;
}

export interface UfaPublicGroup {
  _id: string;
  id: string;
  playerId: string;
  seasonId: string;
  deadlineAt: number;
  status: string;
}

export interface UfaPublicOffer {
  id: string;
  groupId: string;
  franchiseId: string;
  contractLength: number;
  salary: number;
  status: string;
  isMine: boolean;
}

export interface UfaOfferProbability {
  offerId: string;
  probability: number;
}

export interface UfaPublicState {
  groups: UfaPublicGroup[];
  offers: UfaPublicOffer[];
  oddsByGroup: Record<string, UfaOfferProbability[]>;
}

export interface UfaOverviewData {
  statSeasons: { id: string; label: string }[];
  window: {
    isOpen: boolean;
    signingEndDate: string | null;
    contractSeasonName: string | null;
    reason: string | null;
  };
  freeAgents: UfaFreeAgentView[];
  topFreeAgents: UfaFreeAgentView[];
  offerGroups: UfaOfferGroupView[];
  pendingOffers: UfaPendingOfferView[];
  franchises: Franchise[];
  viewer: {
    isSignedInOwner: boolean;
  };
}

export type UfaOverviewMode = "full" | "home";

export interface UseUfaOverviewResult {
  data: UfaOverviewData | undefined;
  isLoading: boolean;
}

export interface UfaCatalog {
  players: Player[];
  nhlStats: PlayerNHLStatLine[];
  nhlTeams: NHLTeam[];
  franchises: Franchise[];
  teams: GSHLTeam[];
  seasons: Season[];
  contracts: Contract[];
}

export type UfaMarketColumn =
  | "player"
  | "salary"
  | "overall"
  | keyof UfaStatView;
export type UfaMarketSort = { key: UfaMarketColumn; ascending: boolean };
