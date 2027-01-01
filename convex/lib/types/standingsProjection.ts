import type { StandingsPowerHistory } from "../../../src/lib/types";

export type NumericStat = number | string | null | undefined;

export type StandingsTeamStatSource = {
  gshlTeamId: string;
  overallRk?: NumericStat;
  powerRk?: NumericStat;
  G?: NumericStat;
  A?: NumericStat;
  P?: NumericStat;
  PM?: NumericStat;
  PIM?: NumericStat;
  GA?: NumericStat;
  SV?: NumericStat;
  SA?: NumericStat;
  SO?: NumericStat;
  PPP?: NumericStat;
  SOG?: NumericStat;
  HIT?: NumericStat;
  BLK?: NumericStat;
  W?: NumericStat;
  GAA?: NumericStat;
  SVP?: NumericStat;
};

export type StandingsMatchupSource = {
  _id: string;
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType?: string | null;
  homeRank?: number | null;
  awayRank?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete?: boolean | null;
};

export type StandingsWeekSource = {
  startDate?: string | number | null;
  endDate?: string | number | null;
  _id: string;
  weekNum: number | string;
  weekType?: string | null;
};

export type StandingsOpponentSource = {
  id: string;
  name: string;
  logoUrl?: string | null;
};

export type StandingsPlayerTotalSource = {
  gshlTeamIds?: readonly string[] | null;
  playerId: string;
  nhlPos?: readonly string[] | null;
  posGroup: string;
  Rating?: NumericStat;
  P?: NumericStat;
  W?: NumericStat;
};

export type StandingsPlayerSplitSource = {
  seasonId: string;
  playerId: string;
  seasonType: string;
};

export type StandingsPlayerSource = {
  _id: string;
  fullName: string;
  nhlPos?: string[] | null;
  defenseSides?: string[] | null;
};

export type StandingsOwnerSource = {
  firstName: string;
  lastName: string;
  nickName?: string | null;
};

export type StandingsConferenceSource = {
  name: string;
  abbr: string;
};

export type StandingsPowerWeekSource = {
  [key: string]: unknown;
  _id: string;
  weekNum: number | string;
  weekType: string;
  startDate?: string | number | null;
};

export type StandingsPowerStatSource = {
  [key: string]: unknown;
  gshlTeamId: string;
  weekId: string;
  formRating?: NumericStat;
  talentRating?: NumericStat;
  powerTalentModel?: string | null;
  powerTalentDetails?: StandingsPowerHistory["weeklyStats"][number]["powerTalentDetails"];
  powerRating?: NumericStat;
  powerRk?: NumericStat;
};
