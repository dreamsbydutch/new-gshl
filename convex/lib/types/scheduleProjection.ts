export type WeeklyScheduleMatchupSource = {
  _id: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: string;
  homeRank?: number | null;
  awayRank?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete?: boolean | null;
  previewRating?: number | null;
  performanceRating?: number | null;
};

export type WeeklyScheduleTeamSource = {
  _id: string;
};

export type WeeklyScheduleFranchiseSource = {
  name: string;
  logoUrl?: string | null;
};

export type WeeklyScheduleConferenceSource = {
  abbr: string;
};
