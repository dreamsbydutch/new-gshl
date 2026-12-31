import type { AwardsList } from "./enums";
import type {
  GSHLTeam,
  Player,
  PlayerAward,
  PlayerTotalStatLine,
  Season,
  TeamAward,
  TeamSeasonStatLine,
} from "./database";
import type {
  AwardCatalogEntry,
  TrophyCaseAwardSection,
  TrophyCaseCard,
  TrophyCaseProps,
} from "./team-ui";

export type AllStarAwardKey = Extract<AwardsList, "firstAS" | "secondAS">;
export type AllStarLineupPosition = "LW" | "C" | "RW" | "D" | "G";

export interface SeasonAwardWinnerCard {
  id: string;
  award: TeamAward;
  catalog: AwardCatalogEntry;
  winnerName: string;
  winnerDetail: string | null;
  logoUrl: string | null;
  nomineeNames: string[];
}

export interface AllStarWinner {
  playerId: string;
  playerName: string;
  positions: string;
  teamName: string | null;
  teamLogoUrl: string | null;
  lineupPosition: AllStarLineupPosition | null;
}

export interface AllStarTeamCard {
  awardKey: AllStarAwardKey;
  title: string;
  winners: AllStarWinner[];
}

export interface PlayerAwardWinner {
  playerId: string;
  playerName: string;
  positions: string;
  teamName: string | null;
  teamLogoUrl: string | null;
  nominees: { id: string; name: string }[];
}

export interface PlayerAwardSection {
  awardKey: AwardsList;
  title: string;
  iconUrl: string | null;
  winners: PlayerAwardWinner[];
}

export type AwardPlayer = Pick<
  Player,
  "id" | "fullName" | "nhlPos" | "defenseSides" | "gshlTeamId"
>;
export type AwardTotal = Pick<
  PlayerTotalStatLine,
  | "seasonId"
  | "seasonType"
  | "playerId"
  | "GP"
  | "Rating"
  | "G"
  | "P"
  | "nhlPos"
  | "posGroup"
  | "gshlTeamIds"
>;
export interface SeasonAwardsProps {
  teamStats: TeamSeasonStatLine[];
  playerAwards: PlayerAward[];
  teamAwards: TeamAward[];
  players: Player[];
  playerTotals: PlayerTotalStatLine[];
  season: Season | null;
  teams: GSHLTeam[];
}

export interface AwardRaceCard {
  id: string;
  title: string;
  imageUrl: string | null;
  ranked: boolean;
  contenders: {
    id: string;
    teamId?: string;
    name: string;
    logoUrl: string | null;
    stat?: string;
  }[];
}

export type BuildTrophyCaseDataInput = TrophyCaseProps;

export interface TrophyCaseSeasonAwards {
  seasonYear: number | string;
  awardNames: string[];
}

export interface BuildTrophyCaseDataResult {
  cards: TrophyCaseCard[];
  awardSections: TrophyCaseAwardSection[];
  awardsBySeason: TrophyCaseSeasonAwards[];
}
