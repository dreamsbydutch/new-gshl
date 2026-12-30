import type { PlayerTotalStatLine, Season } from "./database";
import type { PlayerStatCategoryKey } from "./matchup";
import type { MatchupCategoryConfig } from "./team";

export interface DraftResultInput {
  id: string;
  playerId?: string | null;
  teamId?: string | null;
  pick: number | string | null | undefined;
  round: number | string;
  isSigning: boolean;
}

export interface DraftPerformance {
  playerId: string;
  teamId?: string;
  rating: number | string | null | undefined;
  days: number | string | null | undefined;
  position: string;
  ratingVersion?: string;
  averageRating?: number | null;
}

export interface DraftHistoryPick {
  id: string;
  playerId: string | null;
  name: string;
  position: string;
  pick: number | null;
  round: number | string;
  signing: boolean;
  salary: number | null;
  salaryExpectedRating: number | null;
  signingValue: number | null;
  pickRating?: number | null;
  teamRating: number | null;
  overallRating: number | null;
  ratingVersion?: string;
  days: number | null;
  usageDays: number | null;
  teamDaysPercent: number | null;
  usagePercent: number | null;
  expectedRating: number | null;
  surplus: number | null;
  outcome: { label: string; date: string | null };
}

export interface DraftSigningContract {
  id: string;
  playerId: string;
  ownerId: string;
  start: string | null;
  end: string | null;
  signed: string | null;
  salary: number | null;
}

export interface SigningValue {
  salary: number | null;
  expectedRating: number | null;
  value: number | null;
}

export interface TeamSigningValue {
  teamId: string;
  score: number | null;
  rank: number | null;
  rankedTeams: number;
  graded: number;
  total: number;
}

export interface DraftHistorySeason {
  id: string;
  name: string;
  year: number;
  complete: boolean;
  teamRating: number | null;
  calderRating: number | null;
  calderRank: number | null;
  winner: boolean;
}

export type DraftSeasonTotal = Pick<
  PlayerTotalStatLine,
  "playerId" | "seasonId" | "seasonType" | "posGroup"
> &
  Partial<Pick<PlayerTotalStatLine, PlayerStatCategoryKey>>;

export interface DraftHistoryData {
  seasons: DraftHistorySeason[];
  selectedSeasonId: string | null;
  picks: DraftHistoryPick[];
  /** Season totals for this team's selections, included for a draft review. */
  totals?: DraftSeasonTotal[];
  signingSummary: TeamSigningValue | null;
}

export interface CalderScale {
  min: number;
  max: number;
}

export interface DraftStandingInput {
  teamId: string;
  rank: number;
  rating?: number;
}

export interface DraftStandingComponents {
  beaten: number;
  margin: number;
  consistency: number;
  extremes: number;
}

export interface DraftStandingEntry {
  id: string;
  name: string;
  podiums: number;
  drafts: number;
  topHalf: number;
  qualified: boolean;
  strong: number;
  poor: number;
  components: DraftStandingComponents;
  rawScore: number;
  beaten: number;
  score: number;
  rank: number | null;
}

export type DraftSeasonStatColumn = MatchupCategoryConfig & {
  field: PlayerStatCategoryKey;
  goalie: boolean;
};

export interface DraftSeasonStats {
  columns: DraftSeasonStatColumn[];
  byPlayer: Map<string, string[]>;
}

export interface CareerDraftPositionShare {
  position: string;
  allPicks: number;
  firstRound: number | null;
  firstThreeRounds: number | null;
  middleRounds: number | null;
}

export interface CareerDraftRepeatPick {
  id: string;
  name: string;
  drafts: number;
  years: (number | null)[];
}

export interface CareerDraftProfile {
  total: number;
  drafts: number;
  unique: number;
  repeat: CareerDraftRepeatPick[];
  form: { recent: number; earlier: number; earlierCount: number } | null;
  trend: { year: number; calderRating: number }[];
  averageRating: number | null;
  redrafts: number;
  draftsWithRounds: number;
  positions: CareerDraftPositionShare[];
}

export interface DraftHistoryResultEntry extends DraftHistorySeason {
  pickCount: number;
  barWidth: number | null;
}

export interface OwnerDraftReport {
  data: DraftHistoryData | undefined;
  isLoading: boolean;
  rankedOwners: number;
  scale: CalderScale | null;
  results: DraftHistoryResultEntry[];
  reviewSeasons: (Pick<Season, "id" | "year" | "draftStartAt"> & {
    pickCount: number;
  })[];
  maxPicks: number;
  leaderboard: DraftStandingEntry[];
  owner: DraftStandingEntry | undefined;
  pendingSeasonId: string | null;
  selectSeason: (id: string) => void;
  selections: DraftHistoryPick[];
  stats: DraftSeasonStats;
  career: CareerDraftProfile | null;
  older: { id: string } | undefined;
  newer: { id: string } | undefined;
  season: DraftHistorySeason | undefined;
}
