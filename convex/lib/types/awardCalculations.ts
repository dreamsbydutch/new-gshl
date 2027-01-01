export type TeamAwardOutput = {
  seasonId: string;
  ownerId: string;
  nomineeIds: string[];
  award: string;
};

export type PlayerAwardOutput = {
  seasonId: string;
  playerId: string;
  nomineeIds: string[];
  award:
    | "crosby"
    | "lidstrom"
    | "brodeur"
    | "gretzky"
    | "ovechkin"
    | "firstAS"
    | "secondAS"
    | "connSmythe";
};

export type Candidate = {
  teamId: string;
  value: number;
  overallRk: number | null;
  conferenceRk: number | null;
  rank?: number | null;
};

export type Podium = { winnerId: string; nomineeIds: string[] };

export type AllStarPlayer = {
  playerId: string;
  positions: Set<string>;
  rating: number;
};

export type PlayerTrophyKey =
  | "crosby"
  | "lidstrom"
  | "brodeur"
  | "gretzky"
  | "ovechkin"
  | "connSmythe";

export type PlayerTrophyCandidate = {
  playerId: string;
  value: number;
  rating: number | null;
};
