import type { PlayerTotalStatLine, Season } from "./database";
import type { PlayerStatCategoryKey } from "./matchup";
import type { MatchupCategoryConfig } from "./team";

export interface CalderBreakdown {
  efficiency: number;
  production: number;
  decisions: number | null;
  depth: number;
}
export interface DraftPickInsight {
  provisional?: boolean;
  openSlot: number;
  redraftRank: number;
  expected: number;
  aboveSlot: number;
  surplusPercentile: number;
  forecastDelta: number | null;
}
export interface DraftPublishedGrade {
  score?: number;
  day: number | null;
  insight?: DraftPickInsight;
}
export interface DraftClassReview {
  progress?: number;
  capital: number;
  capitalRating: number;
  day: number | null;
}
export interface DraftPickGrade {
  progress?: number;
  insight?: DraftPickInsight;
  decision?: number | null;
  variance: number;
  score: number;
  day: number | null;
  expected: number;
  surplus: number;
  production: number;
  retention: number;
}
export interface DraftForecast {
  rank: number | null;
  impact: number | null;
  strength?: number;
  alternativeGap?: number;
  position?: string;
}
export interface DraftMeritPick {
  frozenDraft?: DraftForecast;
  _id?: unknown;
  id?: unknown;
  gshlTeamId?: unknown;
  playerId?: unknown;
  isSigning?: unknown;
  pick?: unknown;
}
export interface DraftImpactInput {
  ratingVersion?: unknown;
  seasonType?: unknown;
  playerId?: unknown;
  gshlTeamId?: unknown;
  Rating?: unknown;
}
export interface DraftPickMerit {
  expectedGrade?: number;
  pickId: string;
  teamId: string;
  playerId: string;
  pick: number;
  total: number;
  retained: number;
  merit: number;
  grade?: DraftPickGrade;
}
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
  pickRating?: number | null;
  individualRating?: number;
  insight?: DraftPickInsight;
  keeper?: { years: number; annualSalary: number };
  draftDayRating?: number | null;
  teamRating: number | null;
  performanceRating: number | null;
  ratingVersion?: string;
  days: number | null;
  usageDays: number | null;
  teamDaysPercent: number | null;
  usagePercent: number | null;
  surplusValue: number | null;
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
  capitalRating?: number;
  capitalEfficiency?: number;
}

export type DraftSeasonTotal = Pick<
  PlayerTotalStatLine,
  "playerId" | "seasonId" | "seasonType" | "posGroup"
> &
  Partial<Pick<PlayerTotalStatLine, PlayerStatCategoryKey>>;

export interface DraftHistoryData {
  calderBreakdown?: CalderBreakdown;
  classReview?: DraftClassReview;
  seasons: DraftHistorySeason[];
  selectedSeasonId: string | null;
  picks: DraftHistoryPick[];
  /** Season totals for this team's selections, included for a draft review. */
  totals?: DraftSeasonTotal[];
  signings?: (SigningValue & {
    playerId: string;
    name: string;
    rating: number | null;
  })[];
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
  capitalAdjusted?: { drafts: number; rating: number };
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

export type DraftRatingReview =
  | null
  | { skipped: string }
  | {
      revision: string;
      progress: number;
      patches: {
        id: string;
        seasonId: string;
        teamId: string;
        before: Record<string, unknown>;
        data: {
          calderRating: number | null;
          calderRk: number | null;
          draftMeritSnapshot?: string;
          GMOYRating?: number;
          GMOYRk?: number | null;
        };
      }[];
      picks: Pick<
        DraftHistoryPick & { expectedRating: number | null },
        | "id"
        | "playerId"
        | "pick"
        | "signing"
        | "pickRating"
        | "individualRating"
        | "draftDayRating"
        | "performanceRating"
        | "ratingVersion"
        | "expectedRating"
        | "surplusValue"
      >[];
    };
