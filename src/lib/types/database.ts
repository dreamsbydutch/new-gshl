import type {
  CategoryImpactRatingFields,
  TeamPeriodRatingFields,
  TeamWeekRatingFields,
} from "./stat-rating";
export type { CategoryImpactRatingFields } from "./stat-rating";
// Core database model types
import type { NHL_HOCKEY_OVERALL_VERSION } from "../utils/domain/rating-versions";
import type {
  RosterPosition,
  PositionGroup,
  SeasonType,
  MatchupType,
  EventType,
  ContractType,
  ContractStatus,
  AwardsList,
  ResignableStatus,
} from "./enums";

// Core model types
export interface Season {
  nhlOnly?: boolean;
  id: string;
  legacyId?: string;
  year: number;
  name: string;
  categories: string[];
  rosterSpots: string[];
  startDate: string;
  endDate: string;
  isActive: boolean;
  usesLegacyTies: boolean;
  nhlSchedule?: { cutoffGames: number; totalGames: number; clubs: number };
  signingEndDate: string;
  draftStartAt?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Conference {
  id: string;
  name: string;
  logoUrl: string;
  abbr: string;
  leadReporter?: string | null;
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

export interface Matchup {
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
  rating?: number | null;
  previewRating?: number | null;
  performanceRating?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MatchupMetadata {
  id: string;
  seasonId: string;
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: MatchupType;
  homeRank?: number | null;
  awayRank?: number | null;
  rating?: number | null;
  previewRating?: number | null;
  performanceRating?: number | null;
  createdAt: Date;
}

export interface MatchupLiveState {
  id: string;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete: boolean;
  updatedAt: Date;
}

export interface Event {
  id: string;
  seasonId: string;
  name: string;
  description: string;
  date: string;
  type: EventType;
  createdAt: Date;
  updatedAt: Date;
}

export interface Owner {
  gmLadderRating?: number | null;
  id: string;
  firstName: string;
  lastName: string;
  nickName: string;
  email?: string | null;
  owing: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Franchise {
  arenaName?: string | null;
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
export interface NHLTeam {
  id: string;
  name: string;
  abbr: string;
  logoUrl: string;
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
export interface GSHLTeam {
  arenaName?: string | null;
  id: string;
  seasonId: string;
  franchiseId: string;
  name: string | null;
  abbr: string | null;
  logoUrl: string | null;
  isActive: boolean;
  yahooId: string | null;
  confId: string | null;
  confName: string | null;
  confAbbr: string | null;
  confLogoUrl: string | null;
  ownerId: string | null;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  ownerNickname: string | null;
  ownerEmail: string | null;
  ownerOwing: number | null;
  ownerIsActive: boolean;
}

export interface Player {
  id: string;
  yahooId?: string | null;
  nhlApiId?: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  nhlPos: RosterPosition[];
  /** Display only: LD and RD, main side first. Roster slots use D. */
  defenseSides?: string[] | null;
  posGroup: PositionGroup;
  nhlTeam: string;
  isActive: boolean;
  isSignable: boolean;
  isResignable: ResignableStatus | null;
  preDraftRk?: number | null;
  yahooDraftRk?: number | null;
  otherDraftRk?: number | null;
  dailyFaceoffRk?: number | null;
  nhlRk?: number | null;
  seasonRk?: number | null;
  /** Season Grade. */
  seasonRating?: number | null;
  currentRk?: number | null;
  /** Overall: fantasy worth right now. */
  currentRating?: number | null;
  overallRk?: number | null;
  /** Contract Value, not Overall: the forecast behind base salaries. */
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
  gshlTeamId?: string | null;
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

export interface Contract {
  tradeSigningDate?: string | null;
  id: string;
  playerId: string;
  ownerId: string;
  seasonId: string;
  contractType: ContractType[];
  contractLength: number;
  contractSalary: number;
  signingDate: string;
  startDate: string;
  signingStatus: ContractStatus;
  expiryStatus: ContractStatus;
  expiryDate: string;
  capHit: number;
  capHitEndDate: string;
  createdAt: Date;
  updatedAt: Date;
}

export type DraftContract = Pick<
  Contract,
  | "id"
  | "playerId"
  | "ownerId"
  | "contractType"
  | "signingStatus"
  | "expiryStatus"
  | "expiryDate"
  | "startDate"
  | "capHitEndDate"
> &
  Partial<
    Pick<
      Contract,
      "signingDate" | "tradeSigningDate" | "capHit" | "contractSalary"
    >
  >;

export interface Awards {
  id: string;
  seasonId: string;
  winnerId: string;
  nomineeIds: string[];
  award: AwardsList;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlayerAward {
  id: string;
  seasonId: string;
  playerId: string;
  nomineeIds: string[];
  award: AwardsList;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamAward {
  id: string;
  seasonId: string;
  ownerId: string;
  /** Present only while legacy team-based rows are being migrated. */
  teamId?: string;
  nomineeIds: string[];
  award: AwardsList;
  createdAt: Date;
  updatedAt: Date;
}
export interface DraftPick {
  id: string;
  seasonId: string;
  gshlTeamId: string;
  originalTeamId?: string | null;
  round: string;
  pick: string;
  playerId?: string | null;
  onClockStartedAt?: string | null;
  onClockExpiresAt?: string | null;
  onClockEndedAt?: string | null;
  isTraded: boolean;
  isSigning: boolean;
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
  Rating: number | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerDayHighlight extends PlayerDayStatLine {
  sourcePlayerDayId: string;
  sourceKey: string;
  ratingRank?: number | null;
  categoryRanks: Array<{ category: string; rank: number; value: number }>;
  selectionReasons: string[];
  archiveChecksum: string;
}

export type SeasonDataArchiveStatus =
  | "exporting"
  | "verified"
  | "deleting"
  | "archived"
  | "restored"
  | "failed";
export interface PlayerWeekStatLine extends CategoryImpactRatingFields {
  id: string;
  seasonId: string;
  gshlTeamId: string;
  playerId: string;
  weekId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string;
  days: string;
  GP: string;
  MG: string;
  IR: string;
  IRplus: string; // matches stored schema casing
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
  Rating: number | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerSplitStatLine extends CategoryImpactRatingFields {
  lastRosterDate?: string | null;
  id: string;
  seasonId: string;
  gshlTeamId: string;
  playerId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string | string[];
  seasonType: SeasonType;
  days: string;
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
  Rating: number | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerTotalStatLine extends CategoryImpactRatingFields {
  id: string;
  seasonId: string;
  gshlTeamIds: string[]; // Note: plural in the stored schema
  playerId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string | string[];
  seasonType: SeasonType;
  days: string;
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
  Rating: number | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerCareerSplitStatLine extends CategoryImpactRatingFields {
  id: string;
  gshlTeamId: string;
  playerId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string | string[];
  seasonType: SeasonType;
  days: string;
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
  Rating: number | null;
  ADD: string;
  MS: string;
  BS: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface PlayerCareerTotalStatLine extends CategoryImpactRatingFields {
  id: string;
  gshlTeamIds: string[];
  playerId: string;
  nhlPos: RosterPosition[];
  posGroup: PositionGroup;
  nhlTeam: string | string[];
  seasonType: SeasonType;
  days: string;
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
  Rating: number | null;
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
  sourceHash?: string;
  seasonValue?: number | null;
  rank?: number | null;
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
  seasonRating: number | null;
  hockeyRating?: PlayerNHLHockeyRating;
  overallRating: number | null;
  salary: string; // lowercase in the stored schema
  createdAt: Date;
  updatedAt: Date;
}

// Archived stat line types
export interface ArchivedSkaterDayStatLine {
  id: string;
  originalId: string;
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
  Rating: number;
  ADD: number;
  MS: number;
  BS: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ArchivedGoalieDayStatLine {
  id: string;
  originalId: string;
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
  GP: number;
  MG: number;
  IR: number;
  IRplus: number;
  GS: number;
  W: number;
  GA: number;
  GAA: number;
  SV: number;
  SA: number;
  SVP: number;
  SO: number;
  TOI: number;
  Rating: number;
  ADD: number;
  MS: number;
  BS: number;
  createdAt: Date;
  updatedAt: Date;
}

// Team stat line types
export interface TeamDayStatLine extends CategoryImpactRatingFields {
  performanceRating?: number | null;
  performanceImpact?: number | null;
  id: string;
  seasonId: string;
  gshlTeamId: string;
  weekId: string;
  date: string;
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
  ADD: number;
  MS: number;
  BS: number;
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

export interface TeamSeasonStatLine extends TeamPeriodRatingFields {
  id: string;
  seasonId: string;
  seasonType: SeasonType;
  gshlTeamId: string;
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
  ADD: number;
  MS: number;
  BS: number;

  streak: string;
  powerRk: number;
  teamW: number;
  teamHW: number;
  teamHL: number;
  teamL: number;
  teamT: number;
  teamCCW: number;
  teamCCHW: number;
  teamCCHL: number;
  teamCCL: number;
  teamCCT: number;
  overallRk: number;
  conferenceRk: number;
  wildcardRk?: number | null;
  playersUsed: number;
  hartRating?: number | null;
  hartRk?: number | null;
  norrisRating?: number | null;
  norrisRk?: number | null;
  vezinaRating?: number | null;
  vezinaRk?: number | null;
  calderRating?: number | null;
  calderRk?: number | null;
  jackAdamsRating?: number | null;
  jackAdamsRk?: number | null;
  GMOYRating?: number | null;
  GMOYRk?: number | null;

  createdAt: Date;
  updatedAt: Date;
}
