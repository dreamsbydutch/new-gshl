export type TeamScheduleWeekSource = {
  id: string;
  weekNum: string | number;
  endDate: string | null;
};

export type TeamSource = {
  [key: string]: unknown;
  _id: string;
};

export type FranchiseSource = {
  [key: string]: unknown;
  name: string;
  arenaName?: string | null;
  logoUrl?: string | null;
};

export type ConferenceSource = {
  [key: string]: unknown;
  abbr: string;
};
