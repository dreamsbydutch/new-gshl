import type { MatchupRecords } from "./performance-records";
import type {
  CategoryResult,
  MatchupDetailsTeam,
  MatchupDetailsPayload,
  PlayerStatRow,
  MatchupPlayerWeekRow,
  MatchupDetailsMatchup,
  MatchupDetailsWeek,
  MatchupDetailsNhlTeam,
  MatchupPlayerDayRow,
  StarPlayer,
} from "./index";
import type { ReactNode } from "react";
import type { MatchupPreviewArticle } from "./matchup-preview-article";
import type { buildNHLGameEvents } from "../utils/features/nhl-events";
import type { NHLMatchupPlayerRow, NHLGame } from "./nhl";
import type { PlayerProfileContext } from "./player-profile";

export interface CategoryResultsCardProps {
  records: MatchupRecords | null;
  title: string;
  scores: { away: number; home: number };
  updatedAt: number | null;
  categories: CategoryResult[];
  homeTeam: MatchupDetailsTeam | null;
  awayTeam: MatchupDetailsTeam | null;
  details: MatchupDetailsPayload;
}

export interface MatchupSummaryLayoutProps {
  details: MatchupDetailsPayload;
  categoryPanel: ReactNode;
}

export interface MatchupHeroHeaderProps {
  details: MatchupDetailsPayload;
  records: MatchupRecords | null;
  categories: CategoryResult[];
  scores: { away: number; home: number };
  isComplete: boolean;
  updatedAt: number | null;
}

export interface GameTeamLogoProps {
  team: MatchupDetailsTeam | null;
  size?: 20 | 24;
  showRank?: boolean;
}

export interface MatchupGameImpactProps {
  team: MatchupDetailsTeam | null;
  players: PlayerStatRow[];
  roster: MatchupPlayerWeekRow[];
  standouts?: { id: string; currentRk?: number | null }[];
}

export interface MatchupNHLGamesProps {
  details: MatchupDetailsPayload;
  showActivePreview?: boolean;
}

export interface MatchupPageContentProps {
  matchupId: string;
}

export interface TeamPlayersProps {
  teamId: string;
}

export interface TeamPreviewProps {
  team: MatchupDetailsTeam | null;
  teamId: string;
  article?: MatchupPreviewArticle;
  previewOnly: boolean;
}

export interface MatchupPlayersToWatchProps {
  details: MatchupDetailsPayload;
  previewOnly?: boolean;
  className?: string;
}

export interface MatchupRankBadgeProps {
  rank?: number | string | null;
  children: ReactNode;
  teamId?: string;
}

export interface NHLGameEventsProps {
  events: ReturnType<typeof buildNHLGameEvents>;
  available: boolean;
  upcoming: boolean;
  rosterLoading: boolean;
  rosterError?: string;
}

export interface NHLMatchupContentProps {
  gameId: string;
}

export interface NHLMatchupPlayerTableProps {
  players: NHLMatchupPlayerRow[];
  goalies?: boolean;
  seasonCategories?: readonly string[];
}

export interface NHLThreeStarsProps {
  game: NHLGame;
}

export interface PerformanceRecordBadgeProps {
  records: MatchupRecords | null;
  entityId: string;
  stat: string;
  value?: string;
}

export interface PlayerStatsTableProps {
  matchup: MatchupDetailsMatchup;
  week: MatchupDetailsWeek | null;
  team: MatchupDetailsTeam | null;
  nhlTeams: MatchupDetailsNhlTeam[];
  players: MatchupPlayerWeekRow[];
  opponentDays?: MatchupPlayerDayRow[];
  playerDays?: MatchupPlayerDayRow[];
  records?: MatchupRecords | null;
  headline?: string;
  seasonCategories?: readonly string[];
  currentRoster?: PlayerStatRow[];
}

export interface StarPodiumCardProps {
  star: StarPlayer;
  period: "Day" | "Week";
  profileContext?: PlayerProfileContext;
}

export interface StarsCardProps {
  stars: StarPlayer[];
  title?: string;
  period?: "Day" | "Week";
  profileContext?: PlayerProfileContext;
}

export interface WeekMatchupScrollerProps {
  seasonId: string;
  weekId: string;
  matchupId: string;
}
