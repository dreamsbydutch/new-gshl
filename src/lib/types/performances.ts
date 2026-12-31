export type PerformanceKind =
  | "playerDay"
  | "playerWeek"
  | "playerSplit"
  | "playerTotal"
  | "playerNhl"
  | "teamDay"
  | "teamWeek"
  | "teamSeason"
  | "playerCareer"
  | "teamCareer";

export type PerformanceColumnGroup = "all" | "activity" | "hockey" | "ratings";

export interface PerformanceFilters {
  kind: PerformanceKind;
  seasonIds: string[];
  stat: string;
  direction: "asc" | "desc";
  position: "all" | "skater" | "goalie";
  seasonType: string;
  startDate: string;
  endDate: string;
  minimumGames?: number;
}

/** A stat line reduced to what leaderboards filter, rank and add up. */
export interface PerformanceLine {
  nhlPos?: string[];
  nhlTeam?: string[];
  id: string;
  playerId: string | null;
  teamIds: string[];
  weekId: string | null;
  date: string | null;
  seasonType: string | null;
  position: string;
  stats: Record<string, number | null>;
}

export interface PerformanceRow {
  id: string;
  season: string;
  playerId: string | null;
  teamIds: string[];
  weekId: string | null;
  period: string;
  position: string;
  stats: Record<string, number | null>;
  name: string;
  team: string;
  franchiseId?: string;
  ownerId?: string;
  ownerName?: string;
}

export interface PerformanceResult {
  rows: PerformanceRow[];
  highlightsOnly: boolean;
}
