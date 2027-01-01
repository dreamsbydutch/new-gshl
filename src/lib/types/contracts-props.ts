import type {
  FranchiseContractHistoryRowType,
  UfaFreeAgentView,
  UfaOverviewData,
  MarketPositionSlot,
  UfaOfferGroupView,
} from "./index";
import type { ReactNode } from "react";

export interface ContractHistoryRowProps {
  row: FranchiseContractHistoryRowType;
  rowBg: string;
}

export interface UfaMarketProps {
  players: UfaFreeAgentView[];
  statSeasons: UfaOverviewData["statSeasons"];
  owner: boolean;
  preview: boolean;
  selectedPositions?: readonly MarketPositionSlot[];
}

export interface UfaOfferFormProps {
  player: UfaFreeAgentView;
  preview?: boolean;
  variant?: "inline" | "table";
}

export interface GshlTeamLogoProps {
  src: string | null;
  alt: string;
}

export interface OfferClockProps {
  children: ReactNode;
}

export interface CountdownProps {
  deadlineAt: number;
}

export interface PlayerRowsProps {
  players: UfaFreeAgentView[];
  showStats: boolean;
  showOffers: boolean;
}

export interface PlayerTableProps {
  players: UfaFreeAgentView[];
  showStats?: boolean;
  showOffers?: boolean;
}

export interface ActiveOffersProps {
  groups: UfaOfferGroupView[];
  canShare: boolean;
}

export interface HomeActiveOffersProps {
  groups: UfaOfferGroupView[];
}

export interface HomeFreeAgentsProps {
  players: UfaFreeAgentView[];
}

export interface UfaLeagueOfficeProps {
  preview?: boolean;
  selectedPositions?: readonly MarketPositionSlot[];
}
