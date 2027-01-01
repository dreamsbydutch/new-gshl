import type {
  GSHLTeam,
  MatchupDetailsMatchup,
  MatchupDetailsWeek,
  MatchupPlayerWeekRow,
  MatchupPlayerDayRow,
  PlayerStatRow,
  Season,
} from "./index";

export interface UseDraftTeamsContextNavigationOptions {
  excludedOwnerId?: string | null;
  isLoading: boolean;
  teams: readonly GSHLTeam[];
}

export interface UseMatchupPlayerTableInput {
  matchup: MatchupDetailsMatchup;
  week: MatchupDetailsWeek | null;
  players: MatchupPlayerWeekRow[];
  playerDays: MatchupPlayerDayRow[];
  opponentDays?: MatchupPlayerDayRow[];
  categories?: readonly string[];
  currentRoster?: PlayerStatRow[];
}

export interface UseSeasonNavigationOptions {
  autoSelect?: boolean;
}

export interface UseWeekNavigationOptions {
  autoSelect?: boolean;
  seasonId?: string | null;
}

export interface UseTeamMarketSnapshotOptions {
  ownerId?: string | null;
  seasons: readonly Season[];
  baseSeason?: Season | null;
  enabled?: boolean;
}

export interface UseTradeBlockPlayerIdsOptions {
  rosterOwnerId?: string | null;
  showMarket: boolean;
  includePicks: boolean;
}

export interface UseSubmitUfaOfferOptions {
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

export interface UseWeeklyRatingTrendOptions {
  periodUrl: string;
  through: string;
  trendStartDate: string;
  trendEndDate: string;
}
