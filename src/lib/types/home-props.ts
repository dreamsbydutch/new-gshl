import type { LeagueActivityGroup } from "./league-activity";
import type { ReactNode } from "react";
import type {
  Season,
  LeagueActivityEvent,
  PowerRankingPreviewEntry,
} from "./index";
import type { LeagueTradeSummary } from "./trades";
import type { LineupShameTeam } from "./lineup-shame";
import type { StandingsGroup } from "../utils";

export interface ActivityTeamGroupProps {
  group: LeagueActivityGroup;
  href?: string;
  ownId?: string;
  opponentId?: string;
  showCounts?: boolean;
}

export interface DeferredCardProps {
  label: string;
  children: ReactNode;
  fallback: ReactNode;
}

export interface HomeMobileHeaderProps {
  season: Season | null | undefined;
  seasonLoading: boolean;
}

export interface HomeScoreboardProps {
  seasonId: string;
  ownerTeamId?: string;
}

export interface TradeActivityRowProps {
  trade: LeagueTradeSummary;
}

export interface ActivityRowProps {
  event: LeagueActivityEvent;
  canShare: boolean;
}

export interface LeagueActivityCardProps {
  seasonId?: string;
  seasonLoading?: boolean;
}

export interface TeamMarkProps {
  team: LineupShameTeam;
}

export interface LineupShameCardProps {
  seasonId: string;
}

export interface LineupShamePanelProps {
  seasonId: string;
}

export interface NHLStandingsHomeCardProps {
  seasonId: string;
  seasonYear: string | number;
}

export interface MovementProps {
  entry: PowerRankingPreviewEntry;
}

export interface ScoreMovementProps {
  entry: PowerRankingPreviewEntry;
}

export interface HomeTeamMarkProps {
  entry: PowerRankingPreviewEntry;
}

export interface StandingsPreviewProps {
  seasonId: string;
  selectedSeason: Season | null;
  groups: StandingsGroup[];
  isLoading: boolean;
}

export interface UseHomeActivityOptions {
  seasonId?: string;
  seasonLoading: boolean;
  ownerTeamId?: string;
  opponentId?: string;
  contenderIds: readonly string[];
}

export interface HomeActivityCardProps extends UseHomeActivityOptions {
  teamHref: (teamId: string | null) => string;
}
