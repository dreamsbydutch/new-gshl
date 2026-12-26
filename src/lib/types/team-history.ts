import type { AwardsList, MatchupType } from "./enums";
import type { GSHLTeam, Season } from "./database";
import type {
  TeamScheduleMatchupSummary,
  TeamScheduleTeamSummary,
  TeamScheduleWeekSummary,
} from "./team-schedule";

export interface TeamHistoryMatchupSummary extends TeamScheduleMatchupSummary {
  gameType: MatchupType;
}

export interface TeamHistoryTeamSummary extends TeamScheduleTeamSummary {
  ownerId: string | null;
  ownerFirstName: string | null;
  ownerLastName: string | null;
}

export interface TeamHistoryWeekSummary extends TeamScheduleWeekSummary {
  id: string;
}

export interface TeamHistorySeasonSummary {
  id: string;
  year: string;
  name: string;
  categories: string[];
}

export interface TeamHistoryPayload {
  matchups: TeamHistoryMatchupSummary[];
  teams: TeamHistoryTeamSummary[];
  weeks: TeamHistoryWeekSummary[];
  seasons: TeamHistorySeasonSummary[];
}

export interface UseTeamHistorySummaryOptions {
  ownerId: string | null | undefined;
  enabled?: boolean;
}

export type HistoryRecord = [wins: number, losses: number, ties: number];

export type HistoryMatchupResult = "Win" | "Loss" | "Tie" | "Pending";

export type SeasonMilestoneKey =
  | Extract<AwardsList, "gshlCup" | "president" | "sunview" | "hickory">
  | "final";

export interface SeasonPostseasonRound {
  id: string;
  code: MatchupType;
  logoUrl: string | null | undefined;
  name: string;
  result: HistoryMatchupResult;
  scoreText: string;
  opponent: string | null | undefined;
  final: boolean;
}

export interface SeasonPostseasonSummary {
  champion: boolean;
  rounds: SeasonPostseasonRound[];
  qualified: boolean;
  label: string;
}

export type SeasonCaptainRole = "C" | "A";

export interface SeasonCaptainProfile {
  id: string;
  fullName: string;
  role?: SeasonCaptainRole;
}

export interface SeasonCaptainSnapshot extends SeasonCaptainProfile {
  through?: string;
  previousCaptainId?: string;
  investment?: Record<string, number>;
  talent?: Record<string, number | null>;
  replacements?: Record<string, number>;
  bonuses?: Record<string, number>;
}

export interface SeasonCaptainCandidate extends SeasonCaptainProfile {
  starter: boolean;
  incumbent: boolean;
  score: number;
  last: string;
  adds: number;
}

export interface TeamSeasonsHistoryProps {
  currentTeam: GSHLTeam;
  allTeams: GSHLTeam[];
  seasons: Season[];
}

export type HistoryFilterKey =
  | "season"
  | "opponent"
  | "type"
  | "venue"
  | "result";
export type HistoryFilters = Record<HistoryFilterKey, string[]>;

export interface HistoryFilterOption {
  value: string;
  label: string;
  count: number;
  active?: boolean;
  team?: string | null;
  logoUrl?: string | null;
  record?: string;
  hasGames?: boolean;
}

export interface HistoryFilterGroup {
  key: HistoryFilterKey;
  label: string;
  options: HistoryFilterOption[];
}
export interface TeamHistoryFilterDropdownsProps {
  groups: HistoryFilterGroup[];
  filters: HistoryFilters;
  select: (key: HistoryFilterKey, values: string[]) => void;
  toggle: (key: HistoryFilterKey, value: string) => void;
  reset: () => void;
}
