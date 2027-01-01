import type {
  BracketMatchup,
  Season,
  SeededTeam,
  PlayoffBracketColumn,
  AwardRaceCard,
  AllStarWinner,
  AllStarTeamCard,
  WeeklyTeamUsage,
} from "./index";
import type { ReactNode } from "react";

export interface PreviewMatchupProps {
  matchup: BracketMatchup;
}

export interface LeaguePlayoffPreviewProps {
  season: Season;
}

export interface TeamSlotProps {
  label: string;
  score: number | null;
  team: SeededTeam | null;
  winner: boolean;
}

export interface MatchupCardProps {
  matchup: BracketMatchup;
  connectsLeft: boolean;
  connectsRight: boolean;
  rowSpanClass: string;
  conferenceLogoPlacement?: "above" | "below";
}

export interface BracketColumnProps {
  column: PlayoffBracketColumn;
  index: number;
  columnCount: number;
}

export interface AwardIconProps {
  imageUrl: string | null;
  alt: string;
  fallbackLabel?: string;
  fallbackIcon?: string;
  featured?: boolean;
}

export interface WinnerLogoProps {
  logoUrl: string | null;
  fallbackLabel: string;
}

export interface AwardListProps {
  children: ReactNode;
  valueLabel?: string;
}

export interface AwardRaceRowProps {
  card: AwardRaceCard;
}

export interface AllStarPlayerTileProps {
  player: AllStarWinner | undefined;
  position: string;
}

export interface AllStarLineupCardProps {
  card: AllStarTeamCard;
}

export interface AwardListRowProps {
  awardLabel: string;
  awardImageUrl: string | null;
  awardFallbackLabel?: string;
  awardFallbackIcon?: string;
  winnerName: ReactNode;
  winnerDetail: string | null;
  winnerLogoUrl: string | null;
  winnerFallbackLabel?: string;
  nominees?: ReactNode;
}

export interface AwardSectionProps {
  eyebrow: string;
  title: string;
  children: ReactNode;
  valueLabel?: string;
}

export interface GoalieMaskProps {
  label: string;
}

export interface UsageTableProps {
  entries: WeeklyTeamUsage[];
  conference: string;
  className?: string;
}
