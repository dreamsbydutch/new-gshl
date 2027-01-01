export type TeamHistoryTeamSource = {
  [key: string]: unknown;
  _id: string;
};

export type TeamHistoryFranchiseSource = {
  [key: string]: unknown;
  ownerId: string;
  name: string;
  arenaName?: string | null;
  logoUrl?: string | null;
};

export type TeamHistoryConferenceSource = {
  [key: string]: unknown;
  abbr: string;
};

export type TeamHistoryOwnerSource = {
  [key: string]: unknown;
  _id: string;
  firstName: string;
  lastName: string;
};

export type TeamHistoryWeekSource = {
  [key: string]: unknown;
  _id: string;
  weekNum: string | number;
};

export type TeamHistorySeasonSource = {
  [key: string]: unknown;
  _id: string;
  year: string;
  name: string;
  categories: string[];
};
