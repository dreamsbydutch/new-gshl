export type StatValue = string | number | null | undefined;

export type MatchupSource = {
  [key: string]: unknown;
  _id: string;
  seasonId: string;
  weekId: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: string;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete?: boolean | null;
};

export type TeamSource = {
  [key: string]: unknown;
  _id: string;
};

export type FranchiseSource = {
  [key: string]: unknown;
  name: string;
  abbr: string;
  logoUrl?: string | null;
  homeJerseyUrl?: string | null;
  awayJerseyUrl?: string | null;
};

export type ConferenceSource = {
  [key: string]: unknown;
  abbr: string;
};

export type OwnerSource = {
  [key: string]: unknown;
  nickName?: string | null;
};

export type TeamWeekSource = {
  [key: string]: unknown;
  G?: StatValue;
  A?: StatValue;
  P?: StatValue;
  PM?: StatValue;
  PIM?: StatValue;
  PPP?: StatValue;
  SOG?: StatValue;
  HIT?: StatValue;
  BLK?: StatValue;
  W?: StatValue;
  GA?: StatValue;
  GAA?: StatValue;
  SV?: StatValue;
  SA?: StatValue;
  SVP?: StatValue;
  SO?: StatValue;
};

export type PlayerWeekSource = TeamWeekSource & {
  performanceRating?: number | null;
  performanceRatingVersion?: string | null;
  _id: string;
  gshlTeamId: string;
  nhlPos?: string[] | null;
  posGroup: string;
  nhlTeam?: string[] | null;
  days?: StatValue;
  GP?: StatValue;
  GS?: StatValue;
  MG?: StatValue;
  IR?: StatValue;
  IRplus?: StatValue;
  ADD?: StatValue;
  MS?: StatValue;
  BS?: StatValue;
  Rating?: StatValue;
  ratingVersion?: string | null;
  ratingAppearances?: number | null;
};

export type PlayerSource = {
  [key: string]: unknown;
  _id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  nhlPos?: string[] | null;
  defenseSides?: string[] | null;
  posGroup: string;
  nhlTeam?: string[] | null;
};

export type NhlTeamSource = {
  [key: string]: unknown;
  _id: string;
  name: string;
  abbr: string;
  logoUrl: string;
};
