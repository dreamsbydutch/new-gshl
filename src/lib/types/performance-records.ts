export interface RecordObservation {
  id: string;
  entityId: string;
  kind: "team" | "player";
  stats: Record<string, unknown>;
  label: string;
  matchupId: string;
}
export interface PerformanceRecordBadge {
  entityId: string;
  stat: string;
  direction: "low" | "high";
  tied: boolean;
  provisional: boolean;
  value: number;
  previous: number;
  compared: number;
  ties: number;
  examples: {
    label: string;
    matchupId: string;
    entityId: string;
    kind: "team" | "player";
  }[];
}
export interface MatchupRecords {
  badges: PerformanceRecordBadge[];
  scope: string;
}

export type RecordRow = Record<string, unknown> & { id: string };
export interface RecordReader {
  matchup(id: string): Promise<RecordRow[]>;
  calendar(): Promise<{ seasons: RecordRow[]; weeks: RecordRow[] }>;
  week(
    seasonId: string,
    weekId: string,
    finalizedAt?: number,
  ): Promise<{
    teams: RecordRow[];
    players: RecordRow[];
    matchups: RecordRow[];
  }>;
}
