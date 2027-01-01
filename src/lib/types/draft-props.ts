import type {
  MockDraftDisplayPick,
  MockDraftDisplayNhlTeam,
  DraftHubNextPickNotice,
  DraftHubPickView,
  DraftHubMockProjection,
  DraftRosterTeamView,
  DraftHubEligiblePlayerView,
  DraftPlayerSortKey,
  DraftPlayerSortDirection,
} from "./index";
import type { ReactNode } from "react";

export interface MockDraftPickCardProps {
  projectedPick: MockDraftDisplayPick;
  nhlTeams: MockDraftDisplayNhlTeam[];
}

export interface MockDraftListProps {
  projectedDraftPicks: MockDraftDisplayPick[];
  nhlTeams: MockDraftDisplayNhlTeam[];
}

export interface NextUserPickNoticeProps {
  notice: DraftHubNextPickNotice;
}

export interface DraftTeamLogoProps {
  pick: DraftHubPickView;
  size?: number;
}

export interface DraftFlowPickProps {
  pick: DraftHubPickView;
  isRecent: boolean;
  mockProjection?: DraftHubMockProjection;
  isUndoing?: boolean;
  onUndo?: () => void;
}

export interface DraftPickFlowProps {
  recentPicks: DraftHubPickView[];
  upcomingPicks: DraftHubPickView[];
  mockProjectionByPickId: Record<string, DraftHubMockProjection>;
  canUndoLastPick: boolean;
  isUndoing: boolean;
  onUndoLastPick: () => void;
}

export interface DraftStatusHeroProps {
  activePick: DraftHubPickView | null;
  status:
    | "unavailable"
    | "upcoming"
    | "on_clock"
    | "commissioner_required"
    | "complete";
  completedCount: number;
  remainingCount: number;
  remainingSeconds: number;
  draftStartRemainingSeconds: number;
  draftStartAt: number;
  mockProjection?: DraftHubMockProjection;
}

export interface DraftHubLayoutProps {
  children: React.ReactNode;
}

export interface PickLogoProps {
  pick: DraftHubPickView;
  large?: boolean;
}

export interface DraftPickRailProps {
  picks: DraftHubPickView[];
  recent: boolean;
  compact?: boolean;
  fillHeight?: boolean;
}

export interface DraftModeControlProps {
  seasonId?: string;
}

export interface DraftOwnerLadderProps {
  teams: DraftRosterTeamView[];
}

export interface DraftPickConnectorProps {
  recent: boolean;
}

export interface DraftPlayerTableProps {
  players: DraftHubEligiblePlayerView[];
  activePick: DraftHubPickView | null;
  canSubmit: boolean;
  commissionerRequired: boolean;
  disabledReason: string;
  submittingPlayerId: string | null;
  sortKey: DraftPlayerSortKey;
  sortDirection: DraftPlayerSortDirection;
  onSort: (key: DraftPlayerSortKey) => void;
  onSubmit: (playerId: string) => void;
  error?: string | null;
}

export interface DraftRosterCenterProps {
  teams: DraftRosterTeamView[];
}

export interface TvFrameProps {
  title: string;
  children: ReactNode;
  season?: string;
  hideHeader?: boolean;
}

export interface AvailablePanelProps {
  label: string;
  players: DraftHubEligiblePlayerView[];
  draftRanks: ReadonlyMap<string, number>;
  limit?: number;
  fillHeight?: boolean;
  className?: string;
}
