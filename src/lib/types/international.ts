export type Competition = "best-on-best" | "world-juniors";
export interface InternationalSide {
  team: string;
  score: number;
  result: "W" | "L" | "T";
  points: number;
}
export interface InternationalGame {
  id: string;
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
