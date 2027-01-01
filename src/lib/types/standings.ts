import type {
  Franchise,
  GSHLTeam,
  Season,
  TeamSeasonStatLine,
  Week,
} from "./database";

export interface StandingsGroup {
  title: string;
  teams: (GSHLTeam & {
    franchise?: Franchise;
    seasonStats?: TeamSeasonStatLine;
  })[];
}

export type StandingsTeamRow = StandingsGroup["teams"][number];

export interface StandingsCategoryRank {
  rankedTeams?: number;
  label: string;
  value: number | string | null | undefined;
  rank: number | null;
  isTied?: boolean;
  isLast?: boolean;
}

export interface StandingsTeamGameContext {
  id: string;
  isComplete: boolean;
  opponentRank?: number | null;
  venueLabel?: "v" | "@";
  opponentLogoUrl: string | null;
  opponentName: string;
  resultLabel: string;
  resultTone: "win" | "loss" | "tie" | "upcoming";
  weekLabel: string;
}

export interface StandingsTopPlayer {
  id: string;
  name: string;
  position: string;
  ratingLabel: string;
  statLabel: string;
}

export interface StandingsTeamCardViewModel {
  asOfDay?: string;
  scheduleWindowSize?: number;
  categoryRanks: StandingsCategoryRank[];
  conferenceLabel: string;
  ownerName: string;
  powerRank: number | null;
  awardRaces?: string[];
  currentGame?: StandingsTeamGameContext | null;
  previousGames: StandingsTeamGameContext[];
  streak?: string | null;
  topPlayers: StandingsTopPlayer[];
  upcomingGames: StandingsTeamGameContext[];
}

export interface StandingsTeamCardProps {
  season: Season;
  teamId: string;
  onStreakResolved?: (teamId: string, streak: string) => void;
}

export interface UseStandingsTeamDetailOptions {
  today?: string;
  seasonId?: string | null;
  teamId?: string | null;
  usesLegacyTies?: boolean;
  enabled?: boolean;
}

export interface StandingsGameListProps {
  games: StandingsTeamGameContext[];
  title: string;
}

export interface StandingsCategoryRanksProps {
  categories: StandingsCategoryRank[];
  seasonCategories: string[];
}

export interface StandingsGroupTableProps {
  group: StandingsGroup;
  season: Season;
  standingsType: string;
}

export interface StandingsTableProps {
  groups: StandingsGroup[];
  selectedSeason: Season | null;
  standingsType: string;
}

export type PowerRankingTeam = Pick<
  GSHLTeam,
  "id" | "name" | "abbr" | "logoUrl" | "ownerId"
> &
  Partial<Pick<GSHLTeam, "confName" | "confLogoUrl">>;

export type PowerRankingWeek = Pick<
  Week,
  "id" | "weekNum" | "weekType" | "startDate"
>;

export interface PowerRankingEntry {
  team: PowerRankingTeam;
  rank: number;
  rating: number | null;
  ratingChange: number | null;
  performance?: number | null;
  talent?: number | null;
  talentExplanation?: string;
  ratingChanges?: {
    rating: number | null;
    performance: number | null;
    talent: number | null;
  };
  previousRank: number | null;
  rankChange: number | null;
  color: string;
}

export type PowerRankingChartPoint = {
  weekId: string;
  weekNum: number;
  label: string;
} & Record<string, string | number>;

export interface PowerRankingSeries {
  teamId: string;
  name: string;
  abbr: string;
  color: string;
  currentRank: number;
}

export interface PowerRankingColorSource {
  teamId: string;
  logoUrl: string | null;
  fallbackColor: string;
}

export type PowerRankingPaletteMap = Record<string, string[]>;
export type PowerRankingColorMap = Record<string, string>;

export interface PowerRankingsViewModel {
  isPreseason?: boolean;
  entries: PowerRankingEntry[];
  chartData: PowerRankingChartPoint[];
  series: PowerRankingSeries[];
  regularSeasonLastWeek?: number;
  latestWeek: (PowerRankingWeek & { label?: string }) | null;
}

export interface PowerRankingsProps {
  stats: TeamSeasonStatLine[];
  season: Season | null;
  rankings: PowerRankingsViewModel;
}

export interface PowerRankingsHomeCardProps {
  seasonId?: string;
}

export interface PowerRankingPreviewEntry {
  team: Pick<GSHLTeam, "id" | "name" | "abbr" | "logoUrl">;
  rank: number;
  rating: number | null;
  ratingChange: number | null;
  rankChange: number | null;
  color: string;
}

export interface PowerRankingWeeklyStat {
  gshlTeamId: string;
  weekId: string;
  formRating?: number | null;
  talentRating?: number | null;
  powerTalentModel?: string | null;
  powerTalentDetails?: {
    rosterSize: number;
    unprovenPlayers: number;
    unavailablePlayers: number;
    snapshotDate: string;
    reference: string;
  } | null;
  powerRating?: number | null;
  powerRk?: number | null;
}

export type PowerRankingSeasonStat = Pick<
  TeamSeasonStatLine,
  "gshlTeamId" | "powerRk"
>;

export interface StandingsPowerHistory {
  preseason?: PreseasonPowerRanking[];
  weeks: PowerRankingWeek[];
  weeklyStats: PowerRankingWeeklyStat[];
}

export interface BuildPowerRankingsOptions {
  preseason?: PreseasonPowerRanking[];
  teams: PowerRankingTeam[];
  weeks: PowerRankingWeek[];
  weeklyStats: PowerRankingWeeklyStat[];
  seasonStats: PowerRankingSeasonStat[];
}

export interface PreseasonPowerRanking {
  teamId: string;
  rank: number;
  rating: number;
}
