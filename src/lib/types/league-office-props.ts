import type {
  ConferenceContestConferenceInfo,
  ConferenceContestRawStatRow,
  ConferenceContestBrowserSeason,
  ConferenceContestTrophyWinner,
  ConferenceContestTrophy,
  OwnerRankingBrowserEntry,
  OwnerRankingRecord,
  AwardsList as AwardsListType,
} from "./index";
import type {
  RulebookBlock,
  RulebookRule,
  RulebookSection,
} from "../../content/rulebook";

export interface ConferenceLogoProps {
  conference: ConferenceContestConferenceInfo;
  size?: number;
  decorative?: boolean;
}

export interface ConferenceHeaderProps {
  left: ConferenceContestConferenceInfo;
  right: ConferenceContestConferenceInfo;
}

export interface RawStatsTableProps {
  title: string;
  left: ConferenceContestConferenceInfo;
  right: ConferenceContestConferenceInfo;
  rows: ConferenceContestRawStatRow[];
}

export interface RatingTrendProps {
  seasons: ConferenceContestBrowserSeason[];
  left: ConferenceContestConferenceInfo;
  right: ConferenceContestConferenceInfo;
}

export interface WinnerLogosProps {
  winners: ConferenceContestTrophyWinner[];
}

export interface LeagueOfficeTrophyCaseProps {
  trophies: ConferenceContestTrophy[];
  left: ConferenceContestConferenceInfo;
  right: ConferenceContestConferenceInfo;
}

export interface SeasonExplorerProps {
  selectedSeason: ConferenceContestBrowserSeason;
}

export interface SummaryStatProps {
  label: string;
  value: string;
}

export interface StatusBadgeProps {
  guaranteed: boolean;
}

export interface LeagueHubHeaderProps {
  showMockDraft?: boolean;
}

export interface LeagueOfficeLayoutProps {
  children: React.ReactNode;
}

export interface OwnerMarkProps {
  entry: OwnerRankingBrowserEntry;
}

export interface LeagueOfficeMovementProps {
  entry: OwnerRankingBrowserEntry;
}

export interface RecordCellProps {
  record: OwnerRankingRecord;
}

export interface AwardMarkProps {
  award: AwardsListType;
  label: string;
  size?: number;
}

export interface AwardMarksProps {
  award: AwardsListType;
  count: number;
  label: string;
  negative?: boolean;
}

export interface AwardHeadingProps {
  award: AwardsListType;
  label: string;
}

export interface RatingDetailsProps {
  entry: OwnerRankingBrowserEntry;
}

export interface HighlightProps {
  text: string;
  query: string;
}

export interface RulebookTableProps {
  block: Extract<RulebookBlock, { type: "table" }>;
  query: string;
}

export interface RulebookCalloutProps {
  block: Extract<RulebookBlock, { type: "callout" }>;
  query: string;
}

export interface BlockProps {
  block: RulebookBlock;
  query: string;
}

export interface RuleProps {
  rule: RulebookRule;
  query: string;
}

export interface SectionProps {
  section: RulebookSection;
  rules: RulebookRule[];
  expanded: boolean;
  query: string;
  onToggle: () => void;
}

export interface StageProps {
  title: string;
  children: React.ReactNode;
}

export interface MatchupProps {
  children: React.ReactNode;
}

export interface ConnectorProps {
  afterLabel?: boolean;
}
