/** All evidence is as of the start of the target week. Null impact denotes a bye. */
export interface TeamPowerInput {
  readonly id: string;
  readonly openingRoster: number;
  readonly ownerScore: number;
  readonly impact: readonly (number | null)[];
  readonly expectedCategoryPoints: number | null;
  readonly rosterOverall?: number | null;
}

export interface PowerProfile {
  readonly halfLife: number;
  readonly priorWeeks: number;
  readonly talentWeight: number;
  readonly talentSignal: "category" | "overall" | "blend";
}

export interface PublishedPower {
  id: string;
  grade: number;
  index: number;
  percentile: number;
  form: number;
  formScore: number;
  rank: number;
}

export type ProjectedPlayer = {
  playerId: string;
  positions: string[];
  goalie: boolean;
  availability: number;
  rates: Record<string, number>;
  historySeasons: number;
};

export type DatedOverall = { date: string; grade: number };
export type TalentSnapshot = {
  teamId: string;
  weekId: string;
  model: string;
  overallGrades: Record<string, DatedOverall[]>;
  score: number;
  rating: number | null;
  expectedCategoryPoints: number;
  categoryPoints: Record<string, number>;
  projectedWeeklyStats: Record<string, number>;
  rosterSize: number;
  unprovenPlayers: number;
  unavailablePlayers: number;
  snapshotDate: string;
  referenceWeeks: number;
  reference: "historical" | "projected-league";
  projectedAppearances: number;
  projectedGoalieAppearances: number;
  goalieQualification: number;
};

export interface EarlyEvidence {
  starts: number;
  days: number;
  volume: number;
  congestion: number;
  shooting: number;
  goaltending: number;
  opponent: number;
}
export interface EarlyTeam extends TeamPowerInput {
  evidence: readonly EarlyEvidence[];
  continuity: number;
  projectedVolume: number;
}
