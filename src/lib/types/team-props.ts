import type {
  WaiverPlayer,
  WaiverScheduleDay,
  WaiverSortProps,
  WaiverStat,
} from "./index";
import type {
  GSHLTeam,
  OwnerDraftReport,
  TeamHistoryGame,
  TeamHistoryTeamSummary,
  TradeCapImpactSeason,
  TradeAsset,
  NHLTeam,
  TradeRatingLookup,
  TradePartner,
  TradePlayerAsset,
  TradePickAsset,
  TradeSideSummary,
  Season,
  MarketCapSeasonProjection,
  TradeProposalItem,
  Player,
  Contract,
  TeamScheduleTeamSummary,
  AwardsList as AwardsListType,
  SeasonCaptainProfile,
  SeasonCaptainCandidate,
  MarketPositionSlot,
  TrophyCaseCard,
  TrophyCaseAwardSection,
} from "./index";
import type { TeamMarketSnapshotData } from "./market-snapshot";
import type { indexCategories } from "../utils/features/roster-categories";
import type { TradeProposalAssetDetail } from "./trades";

export interface ArenaNameEditorProps {
  team: GSHLTeam;
}

export interface DraftComparisonProps {
  report: OwnerDraftReport;
}

export interface DraftCareerProps {
  report: OwnerDraftReport;
}

export interface HistoryMatchupListProps {
  schedule: TeamHistoryGame[];
  teams: TeamHistoryTeamSummary[];
  teamInfo: GSHLTeam;
}

export interface CapImpactRowProps {
  teamLabel: string;
  seasons: readonly TradeCapImpactSeason[];
  isLoading?: boolean;
}

export interface TeamTradeColumnProps {
  title: string;
  logoUrl?: string | null;
  assets: readonly TradeAsset[];
  selectedIds: readonly string[];
  onToggle: (id: string) => void;
  nhlTeams: NHLTeam[];
  ratingLookup?: TradeRatingLookup;
  isLoading?: boolean;
  emptyPartnerMessage?: string;
  partnerSelect?: {
    partners: readonly TradePartner[];
    value: string;
    onChange: (ownerId: string) => void;
  };
}

export interface PlayerPickRowProps {
  player: TradePlayerAsset;
  selected: boolean;
  onToggle: () => void;
  nhlTeams: NHLTeam[];
  ratingLookup?: TradeRatingLookup;
}

export interface DraftPickRowProps {
  pick: TradePickAsset;
  selected: boolean;
  onToggle: () => void;
}

export interface TradePackagePanelProps {
  teamName: string;
  logoUrl?: string | null;
  assets: readonly TradeAsset[];
  summary: TradeSideSummary;
  capSeasons: readonly TradeCapImpactSeason[];
  capLoading?: boolean;
  nhlTeams: NHLTeam[];
  ratingLookup?: TradeRatingLookup;
  tone: "viewer" | "partner";
  onRemove: (id: string) => void;
}

export interface MakeTradeBuilderProps {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  seasons: readonly Season[];
  baseSeason?: Season | null;
  viewerCapSeasons?: readonly MarketCapSeasonProjection[];
}

export interface OpenMarketTradeOffersProps {
  variant?: "full" | "compact";
  onCounter?: (proposal: TradeProposalItem) => void;
}

export interface TeamRosterLineupProps {
  teamLineup: Array<Array<Array<Player | null>>>;
  contractedPlayerIds: ReadonlySet<string>;
  contractByPlayerId: Map<string, Contract>;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  seasonId?: string;
}

export interface RosterPlayerCardProps {
  player: Player;
  contract?: Contract;
  isUnderContract: boolean;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  className?: string;
  seasonId?: string;
}

export interface RosterReserveSectionProps {
  players: Player[];
  title: "Bench" | "IR";
  contractedPlayerIds: ReadonlySet<string>;
  contractByPlayerId: Map<string, Contract>;
  showSalaries: boolean;
  nhlTeamByAbbr: Map<string, NHLTeam>;
  seasonId?: string;
}

export interface ScheduleTeamIdentityProps {
  team?: TeamScheduleTeamSummary;
  fallbackName: string;
  rank?: number | null;
  away?: boolean;
}

export interface TeamWeekDisplayProps {
  label: string | number | undefined;
}

export interface CalderFinishProps {
  winner: boolean;
  rank: number | null;
}

export interface RosterDaysProps {
  days: number | null;
  percent: number | null;
}

export interface TeamHeadingSelectProps {
  name: string;
}

export interface TeamMarketSnapshotProps {
  snapshot: TeamMarketSnapshotData | null;
  isLoading?: boolean;
  teamName?: string | null;
  selectedPositions?: readonly MarketPositionSlot[];
  onTogglePosition?: (slot: MarketPositionSlot) => void;
  onClearPositions?: () => void;
}

export interface AwardColumnHeadingProps {
  iconAward?: AwardsListType;
  label: string;
  title: string;
}

export interface AwardCountMarksProps {
  count: number | undefined;
  iconAward: AwardsListType;
  label: string;
}

export interface CaptainNameProps {
  captain: SeasonCaptainProfile;
}

export interface SeasonCaptainProps {
  teamId: string;
  season: Season;
}

export interface CaptainSelectionProps {
  teamId: string;
  seasonId: string;
  candidates: SeasonCaptainCandidate[];
}

export interface TradeAssetDialogProps {
  candidates: TradeAsset[];
  nhlTeams?: NHLTeam[];
  ratingLookup?: TradeRatingLookup;
  pending: boolean;
  onClose: () => void;
  onSave: (
    items: Array<
      ({ playerId: string } | { pickId: string }) & { note: string }
    >,
  ) => Promise<void>;
}

export interface TradeBlockProps {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  mode?: "all" | "league" | "myBlock";
  selectedPositions?: readonly MarketPositionSlot[];
  onStartTrade?: (asset?: TradeAsset) => void;
}

export interface TradeListingRowsProps {
  listings: TradeAsset[];
  nhlTeams: NHLTeam[];
  lookup?: ReturnType<typeof indexCategories>;
  seasonRatings?: TradeRatingLookup;
  seasonSort?: boolean;
  viewer?: string | null;
  busy?: boolean;
  onSaveNote?: (row: TradeAsset, note: string) => Promise<void>;
  onRemove?: (row: TradeAsset) => void;
  onTrade?: (row: TradeAsset) => void;
}

export interface InlineListingNoteInputProps {
  assetName: string;
  initialNote: string;
  onSave: (note: string) => Promise<void>;
}

export interface ListingNoteProps {
  note: string;
}

export interface TradeProposalAssetListProps {
  heading: string;
  teamLogoUrl?: string | null;
  salaryTotal: number;
  assets: readonly TradeProposalAssetDetail[];
  nhlTeams: NHLTeam[];
  tone: "receive" | "send";
  compact?: boolean;
}

export interface TradeScopeStripProps {
  receiveAssets: readonly TradeProposalAssetDetail[];
  sendAssets: readonly TradeProposalAssetDetail[];
  receiveSalary: number;
  sendSalary: number;
  compact?: boolean;
}

export interface TradeProposalsTrayProps {
  compact?: boolean;
  incoming: readonly TradeProposalItem[];
  outgoing: readonly TradeProposalItem[];
  recent: readonly TradeProposalItem[];
  nhlTeams?: NHLTeam[];
  busyProposalId: string | null;
  onAccept: (proposal: TradeProposalItem) => Promise<void>;
  onDecline: (proposal: TradeProposalItem) => Promise<void>;
  onCancel: (proposal: TradeProposalItem) => Promise<void>;
  onCounter?: (proposal: TradeProposalItem) => void;
}

export interface TrophySectionDividerProps {
  label: string;
}

export interface TrophyImageProps {
  imageUrl: string;
  alt: string;
}

export interface FranchiseLogoProps {
  logoUrl: string | null;
  teamName: string | null;
  className?: string;
}

export interface FeaturedCupImageProps {
  imageUrl: string;
  alt: string;
}

export interface FeaturedCupShowcaseProps {
  cards: readonly (Pick<
    TrophyCaseCard,
    "id" | "seasonYear" | "franchiseName" | "franchiseLogoUrl"
  > & { catalog: Pick<TrophyCaseCard["catalog"], "imageUrl"> })[];
}

export interface TrophyWinProps {
  card: Pick<
    TrophyCaseCard,
    "seasonYear" | "franchiseName" | "franchiseLogoUrl"
  > & { catalog: Pick<TrophyCaseCard["catalog"], "fullName" | "imageUrl"> };
  symbol?: string;
}

export interface TrophyAwardRowProps {
  section: TrophyCaseAwardSection;
}

export interface WaiverWireProps {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  selectedPositions?: readonly MarketPositionSlot[];
}

export interface WaiverTableProps extends WaiverSortProps {
  columns: readonly WaiverStat[];
  players: readonly WaiverPlayer[];
  nhlTeams: NHLTeam[];
  lookup?: ReturnType<typeof indexCategories>;
  seasonRatings?: TradeRatingLookup;
  scheduleDays?: readonly WaiverScheduleDay[];
  remainingByTeam?: ReadonlyMap<string, number>;
  periodLabel?: string;
  canAdd?: boolean;
  viewerTeamName?: string | null;
  addingPlayerId?: string | null;
  busy?: boolean;
  onAdd?: (player: WaiverPlayer) => void;
}
