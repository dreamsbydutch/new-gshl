import type { HockeySides } from "./hockey-ratings";
import type { Season, Player } from "./index";
import type { PlayerHistorySplit, PlayerHistoryTeam } from "./player-history";
import type { ReactNode } from "react";
import type { NhlPlayerProfile } from "./nhl-player-profile";
import type {
  PlayerProfileStatLine,
  PlayerProfileContext,
} from "./player-profile";

export interface FittedPlayerNameProps {
  name: string;
  className?: string;
}

export interface NHLLogoListProps {
  teams: ReadonlyArray<{ id: string; name: string; logoUrl: string }>;
  size?: number;
  className?: string;
}

export interface PlayerAwardHistoryProps {
  playerId: string;
  seasons: readonly Pick<Season, "id" | "name" | "year">[];
  splits: readonly PlayerHistorySplit[];
}

export interface GameLogBoundaryProps {
  children: ReactNode;
}

export interface PlayerGameLogProps {
  playerId: string;
  nhlApiId?: string | null;
  goalie: boolean;
  seasons: readonly Pick<Season, "id" | "year" | "categories">[];
}

export interface PlayerGshlHistoryProps {
  playerId: string;
  goalie: boolean;
  seasons: readonly Pick<Season, "id" | "name" | "year" | "isActive">[];
}

export interface PlayerHockeyRatingsProps {
  nhlPlayerId: number;
}

export interface PlayerInjuryBadgeProps {
  name: string;
  teams?: string | string[] | null;
}

export interface PlayerNewsNotesProps {
  playerId: string;
}

export interface PlayerNhlDetailsProps {
  data?: NhlPlayerProfile;
  loading: boolean;
  ratings: ReadonlyMap<number | undefined, number | null>;
  error?: string;
  inProgressSeasonId?: string;
}

export interface PlayerMoneyCardProps {
  title: string;
  salary: string;
  team?: { name?: string | null; logoUrl?: string | null };
  details: [string, string | null | undefined][];
}

export interface StatsTableProps {
  rows: { key: string; label: ReactNode; stats: PlayerProfileStatLine }[];
  goalie: boolean;
  period: "playerDayStatLines" | "playerWeekStatLines" | "playerTotalStatLines";
  caption: string;
}

export interface PlayerProfileContentProps {
  playerId: string;
  context: PlayerProfileContext;
}

export interface PlayerProfileHeaderProps {
  player: Player;
  nhl?: NhlPlayerProfile;
  context: PlayerProfileContext;
}

export interface NhlProfileContentProps {
  nhlId: number;
  context: PlayerProfileContext;
}

export interface PlayerProfileTriggerProps {
  playerId?: string | null;
  nhlId?: number | null;
  name: string;
  context?: PlayerProfileContext;
  children?: ReactNode;
  className?: string;
}

export interface NewsPhotoProps {
  src?: string;
}

export interface PlayerRecentNewsProps {
  nhlApiId?: string | null;
}

export interface PlayerSeasonHistoryProps {
  league: "GSHL" | "NHL";
  goalie: boolean;
  rows: readonly {
    season: { id: string; name: string };
    stats: PlayerHistorySplit["stats"];
    teams: readonly Pick<PlayerHistorySplit, "teamId" | "id" | "stats">[];
  }[];
  teamsById: ReadonlyMap<string, Pick<PlayerHistoryTeam, "name" | "logoUrl">>;
  phase: string;
  setPhase: (value: string) => void;
  totals?: PlayerHistorySplit["stats"];
  truncated?: boolean;
  inProgressSeasonId?: string;
}

export interface PlayerTeamLogoProps {
  src?: string | null;
  name: string;
  size?: number;
}

export interface PlayerTradeBlockBadgeProps {
  playerId: string;
}

export interface PlayerTransactionListProps {
  playerId: string;
  seasons: readonly Pick<Season, "id" | "name" | "nhlOnly" | "isActive">[];
  initialSeasonId?: string;
}

export interface HockeySidesProps {
  ratings: HockeySides;
  goalie: boolean;
}
