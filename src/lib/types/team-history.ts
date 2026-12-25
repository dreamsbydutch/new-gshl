import type { MatchupType } from "./enums";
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

export type HistoryFilterKey =
  | "season"
  | "opponent"
  | "type"
  | "venue"
  | "result";
export type HistoryFilters = Record<HistoryFilterKey, string[]>;
export interface HistoryFilterGroup {
  key: HistoryFilterKey;
  label: string;
  options: {
    value: string;
    label: string;
    count: number;
    active?: boolean;
    team?: string | null;
    logoUrl?: string | null;
    record?: string;
    hasGames?: boolean;
  }[];
}
export interface TeamHistoryFilterDropdownsProps {
  groups: HistoryFilterGroup[];
  filters: HistoryFilters;
  select: (key: HistoryFilterKey, values: string[]) => void;
  toggle: (key: HistoryFilterKey, value: string) => void;
  reset: () => void;
}
