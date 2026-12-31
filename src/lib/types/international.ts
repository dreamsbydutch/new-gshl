export type Competition =
  | "best-on-best"
  | "world-juniors"
  | "u18"
  | "world-championship"
  | "olympics"
  | "four-nations"
  | "world-cup"
  | "summit-series"
  | "canada-cup";
export interface InternationalSide {
  team: string;
  score: number;
  result: "W" | "L" | "T";
  points: number;
}
export interface InternationalAppearance {
  competition: "best-on-best" | "world-juniors" | "world-championship" | "u18";
  year: number;
  team: string;
  status: "played" | "rostered" | "didNotPlay";
  gamesPlayed?: number;
  minimumGamesPlayed?: number;
  gpDisputed?: boolean;
  conflictingGamesPlayed?: boolean;
}
export interface PlayerInternationalHistoryResult {
  playerId: string;
  groups?: {
    label: string;
    played: number;
    rows: {
      year: number;
      tournament: string;
      team: string;
      games: string;
      played: boolean;
    }[];
  }[];
  error?: "auth" | "unavailable";
}
export interface InternationalGame {
  id: string;
  podium?: readonly string[];
  sourceRow?: number;
  year: number;
  phase: string;
  teamA: InternationalSide;
  teamB: InternationalSide;
  ot: "OT" | "2OT" | "SO" | null;
  note: string | null;
}
export interface InternationalRecord {
  team: string;
  gp: number;
  wins: number;
  losses: number;
  ties: number;
  gf: number;
  ga: number;
  diff: number;
  points: number;
  winPct: number;
}
