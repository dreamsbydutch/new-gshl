import type { GSHLTeam, TeamAward } from "./database";

export type ConferenceContestRatingMode = "current" | "allTime";

export interface ConferenceContestConferenceInfo {
  id: string;
  name: string;
  abbr: string | null;
  logoUrl: string | null;
}

export interface ConferenceContestRecord {
  wins: number;
  losses: number;
  ties: number;
}

export interface ConferenceContestRawStatRow {
  label: string;
  left: string | number;
  right: string | number;
}

export interface ConferenceContestRatingComponents {
  headToHead: number;
  playoffs: number;
  cups: number;
  awards: number;
}

export type ConferenceContestComponentKey =
  keyof ConferenceContestRatingComponents;

export interface ConferenceContestRating {
  ratingByConferenceId: Record<string, number>;
  componentsByConferenceId: Record<string, ConferenceContestRatingComponents>;
}

export interface ConferenceContestAwardSummary {
  awardsByConferenceId: Record<string, TeamAward[]>;
  awardPointsByConferenceId: Record<string, number>;
  coachAwardsByConferenceId: Record<string, TeamAward[]>;
  gmAwardsByConferenceId: Record<string, TeamAward[]>;
}

export interface ConferenceContestSeasonViewModel
  extends ConferenceContestAwardSummary,
    ConferenceContestRating {
  seasonId: string;
  seasonName: string;
  seasonYear: number;
  isActive: boolean;
  regularSeasonProgress: number;
  leftConference: ConferenceContestConferenceInfo;
  rightConference: ConferenceContestConferenceInfo;
  championTeamsByConferenceId: Record<string, GSHLTeam[]>;
  finalsTeamsByConferenceId: Record<string, GSHLTeam[]>;
  playoffTeamsByConferenceId: Record<string, GSHLTeam[]>;
  seasonRecordByConferenceId: Record<string, ConferenceContestRecord>;
  playoffRecordByConferenceId: Record<string, ConferenceContestRecord>;
  headToHeadRecordByConferenceId: Record<string, ConferenceContestRecord>;
}

export interface ConferenceContestTrendPoint {
  seasonId: string;
  seasonName: string;
  seasonYear: number;
  ratingByConferenceId: Record<string, number>;
}

export interface ConferenceContestOverallViewModel
  extends ConferenceContestAwardSummary {
  leftConference: ConferenceContestConferenceInfo;
  rightConference: ConferenceContestConferenceInfo;
  currentRating: ConferenceContestRating;
  allTimeRating: ConferenceContestRating;
  trend: ConferenceContestTrendPoint[];
  championTeamsByConferenceId: Record<string, GSHLTeam[]>;
  finalsTeamsByConferenceId: Record<string, GSHLTeam[]>;
  playoffTeamsByConferenceId: Record<string, GSHLTeam[]>;
  seasonRecordByConferenceId: Record<string, ConferenceContestRecord>;
  playoffRecordByConferenceId: Record<string, ConferenceContestRecord>;
  headToHeadRecordByConferenceId: Record<string, ConferenceContestRecord>;
}

export interface ConferenceContestBrowserCounts {
  headToHeadWinsByConferenceId: Record<string, number>;
  playoffWinsByConferenceId: Record<string, number>;
  playoffTeamsByConferenceId: Record<string, number>;
  finalistsByConferenceId: Record<string, number>;
  championsByConferenceId: Record<string, number>;
  awardsByConferenceId: Record<string, number>;
}

/** Exact season payload rendered by the Conference Contest browser view. */
export interface ConferenceContestBrowserSeason
  extends ConferenceContestBrowserCounts {
  seasonId: string;
  seasonName: string;
  seasonYear: number;
  isActive: boolean;
  regularSeasonProgress: number;
  leftConference: ConferenceContestConferenceInfo;
  rightConference: ConferenceContestConferenceInfo;
  ratingByConferenceId: Record<string, number>;
  gamesPlayedByConferenceId: Record<string, number>;
  headToHeadRecordByConferenceId: Record<string, ConferenceContestRecord>;
}

export interface ConferenceContestTrophyWinner {
  seasonName: string;
  teamName: string;
  teamAbbr: string;
  logoUrl: string | null;
}

export interface ConferenceContestTrophy {
  award: TeamAward["award"];
  winnersByConferenceId: Record<string, ConferenceContestTrophyWinner[]>;
}

/** Exact all-time payload rendered above the season explorer. */
export interface ConferenceContestBrowserOverall
  extends ConferenceContestBrowserCounts {
  leftConference: ConferenceContestConferenceInfo;
  rightConference: ConferenceContestConferenceInfo;
  trophies: ConferenceContestTrophy[];
  coachAwardsByConferenceId: Record<string, number>;
  gmAwardsByConferenceId: Record<string, number>;
}

export interface ConferenceContestBrowserView {
  overall: ConferenceContestBrowserOverall | null;
  seasons: ConferenceContestBrowserSeason[];
}

export type ConferenceContestWinner = "home" | "away" | "tie" | "unknown";
