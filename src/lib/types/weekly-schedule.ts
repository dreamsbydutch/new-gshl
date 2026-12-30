import type { GSHLTeam } from "./database";

export interface WeeklyScheduleMatchupSummary {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: string;
  homeRank: number | null;
  awayRank: number | null;
  homeScore: number | null;
  awayScore: number | null;
  homeWin: boolean | null;
  awayWin: boolean | null;
  isComplete: boolean;
}

export interface WeeklyScheduleTeamSummary {
  id: string;
  name: string | null;
  logoUrl: string | null;
  confAbbr: string | null;
}

export interface WeeklyScheduleSummary {
  teamStats?: { gshlTeamId: string; Rating: number | null; ADD: number }[];
  matchups: WeeklyScheduleMatchupSummary[];
  teams: WeeklyScheduleTeamSummary[];
}

export interface UseWeeklyScheduleSummaryOptions {
  seasonId: string | null;
  weekId: string | null;
  enabled?: boolean;
}

export interface WeeklyTeamUsage {
  team: Pick<GSHLTeam, "id" | "name" | "abbr" | "logoUrl" | "ownerId">;
  adds: number | null;
}
