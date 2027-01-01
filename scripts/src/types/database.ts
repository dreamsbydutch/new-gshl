import type {
  CategoryImpactRatingFields,
  TeamWeekRatingFields,
  MatchupRatingFields,
} from "../../../src/lib/types/stat-rating";
// Core database model types
import type { NHL_HOCKEY_OVERALL_VERSION } from "../../../src/lib/utils/domain/rating-versions";
import type {
  RosterPosition,
  PositionGroup,
  SeasonType,
  MatchupType,
  ResignableStatus,
} from "./enums";

// Core model types
export interface Season {
  nhlOnly?: boolean;
  id: string;
  year: number;
  name: string;
  categories: string[];
  rosterSpots: string[];
  startDate: string;
  endDate: string;
  isActive: boolean;
  usesLegacyTies: boolean;
  signingEndDate: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Week {
  id: string;
  seasonId: string;
  weekNum: number;
  weekType: SeasonType;
  gameDays: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isPlayoffs: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Matchup extends MatchupRatingFields {
  id: string;
  seasonId: string;
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: MatchupType;
  homeRank?: number | null;
  awayRank?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Franchise {
  id: string;
  ownerId: string;
  name: string;
  abbr: string;
  logoUrl: string;
  confId: string;
  beatWriter?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface Team {
  id: string;
  seasonId: string;
  franchiseId: string;
  yahooId: string;
  confId: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface Player {
  id: string;
  yahooId?: string | null;
  nhlApiId?: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string;
  isActive: boolean;
  isSignable: boolean;
  isResignable: ResignableStatus | null;
  preDraftRk?: number | null;
  nhlRk?: number | null;
  dailyFaceoffRk?: number | null;
  seasonRk?: number | null;
  seasonRating?: number | null;
  overallRk?: number | null;
  overallRating?: number | null;
  salary?: number | null;
  age?: number | null;
  birthday?: string | null;
  country?: string | null;
  handedness?: string | null;
  jerseyNum?: number | null;
  weight?: number | null;
  height?: number | null;
  lineupPos?: RosterPosition | null;
  ownerId?: string | null;
  nhlContractStatus?: string | null;
  nhlContractLength?: number | null;
  nhlSalary?: number | null;
  nhlCapHit?: number | null;
  nhlClauses?: string | null;
  nhlStartYear?: number | null;
  nhlSigningDate?: string | null;
  nhlSigningAgent?: string | null;
  nhlSigningGm?: string | null;
  nhlSigningStatus?: string | null;
  nhlExpiryYear?: number | null;
  nhlExpiryStatus?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Player stat line types
export interface PlayerDayStatLine extends CategoryImpactRatingFields {
  lineupAccountingFinalized?: boolean;
  id: string;
  seasonId: string;
  gshlTeamId: string;
  playerId: string;
  weekId: string;
  date: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string;
  dailyPos: RosterPosition;
  bestPos: RosterPosition;
  fullPos: RosterPosition;
  opp: string;
  score: string;
  GP: string;
  MG: string;
  IR: string;
  IRplus: string;
  GS: string;
  G: string;
  A: string;
  P: string;
  PM: string;
  PIM: string;
  PPP: string;
  SOG: string;
  HIT: string;
  BLK: string;
  W: string;
  GA: string;
  GAA: string;
  SV: string;
  SA: string;
  SVP: string;
  SO: string;
  TOI: string;
  Rating: string;
  averageRating?: number | null;
  ratingVersion?: string | null;
  ratingAppearances?: number | null;
  performanceRating?: number | null;
  performanceRatingVersion?: string | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerNHLHockeyRating {
  sourceId?: string;
  modelVersion: typeof NHL_HOCKEY_OVERALL_VERSION;
  units: "goals-above-same-position-reference";
  seasonValue: number | null;
  rank: number | null;
  qualification:
    | "ranked"
    | "provisional"
    | "incomplete"
    | "insufficient-reference"
    | "no-nhl-games"
    | "missing-source"
    | "unresolved-player"
    | "source-stat-mismatch";
  sourceFetchedAt?: number;
  nhlPlayerId?: number;
  sourceGames?: number;
  sourcePosition?: "F" | "D" | "G";
  identityResolution?: "canonical" | "reviewed-source";
  identityReviewHash?: string;
  reasons: string[];
}

export interface PlayerNHLStatLine {
  GS?: number | string | null;
  id: string;
  seasonId: string;
  playerId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string;
  age: string;
  GP: string;
  G: string;
  A: string;
  P: string;
  PM: string;
  PIM: string;
  PPP: string;
  SOG: string;
  HIT: string;
  BLK: string;
  W: string;
  GA: string;
  GAA: string;
  SV: string;
  SA: string;
  SVP: string;
  SO: string;
  QS: string;
  RBS: string;
  TOI: string;
  seasonRating: string; // lowercase in the stored schema
  hockeyRating?: PlayerNHLHockeyRating;
  overallRating: string; // lowercase in the stored schema
  salary: string; // lowercase in the stored schema
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamWeekStatLine extends TeamWeekRatingFields {
  id: string;
  seasonId: string;
  gshlTeamId: string;
  weekId: string;
  days: number;
  GP: number;
  MG: number;
  IR: number;
  IRplus: number;
  GS: number;
  G: number;
  A: number;
  P: number;
  PM: number;
  PIM: number;
  PPP: number;
  SOG: number;
  HIT: number;
  BLK: number;
  W: number;
  GA: number;
  GAA: number;
  SV: number;
  SA: number;
  SVP: number;
  SO: number;
  TOI: number;
  Rating: number | null;
  formRating?: number | null;
  talentRating?: number | null;
  powerRating: number;
  powerRk: number;
  ADD: number;
  MS: number;
  BS: number;
  createdAt: Date;
  updatedAt: Date;
}
