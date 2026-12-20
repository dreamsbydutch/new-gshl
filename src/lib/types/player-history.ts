export interface PlayerTransaction {
  transactionId: string;
  kind: "add" | "drop" | "trade";
  date: string;
  timeShown: string;
  description: string;
  teams?: Pick<PlayerHistoryTeam, "id" | "name" | "logoUrl">[];
}

export interface PlayerHistoryEvent {
  id: string;
  seasonId: string;
  date: string | null;
  type: "draft" | "signing" | "add" | "drop" | "trade";
  teamId: string | null;
  fromTeamId?: string;
  teamName?: string;
  teamLogoUrl?: string | null;
  fromTeamName?: string;
  fromTeamLogoUrl?: string | null;
  detail: string;
  inferred?: boolean;
}
export interface PlayerHistoryTeam {
  id: string;
  franchiseId?: string;
  name: string;
  seasonId: string;
  logoUrl: string | null;
}

export interface PlayerHistorySplit {
  lastRosterDate?: string | null;
  id: string;
  seasonId: string;
  teamId: string;
  phase: string;
  stats: Record<string, number | string | null>;
}
export interface PlayerHistorySummary {
  teams: PlayerHistoryTeam[];
  seasons: { id: string; name: string; year: number }[];
  splits: PlayerHistorySplit[];
  totals: Omit<PlayerHistorySplit, "teamId" | "lastRosterDate">[];
  events: PlayerHistoryEvent[];
  truncated: boolean;
}
export interface PlayerHistoryActivity {
  events: PlayerHistoryEvent[];
  rosterDays: number;
  firstDate: string | null;
  lastDate: string | null;
  truncated: boolean;
}
