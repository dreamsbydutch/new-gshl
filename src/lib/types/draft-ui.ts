import type {
  Contract,
  DraftPick,
  GSHLTeam,
  Player,
  PlayerDirectoryEntry,
  Season,
} from "./database";
import type { RosterPosition } from "./enums";
import type { TeamDraftView, ToggleItem } from "./nav";

export interface DraftBoardToolbarProps {
  toolbarKeys: ToggleItem<string | null>[];
  activeKey: string | null;
  className?: [string?, string?, string?];
}

export interface MockDraftProps {
  seasonId: string;
}

export interface MockDraftPreviewProps {
  seasonId: string;
}

/**
 * Allow for legacy single-position string as well as current array form
 */
export type DraftBoardPlayer = PlayerDirectoryEntry & {
  nhlPos: RosterPosition[] | RosterPosition;
};

export interface TeamDraftPickListProps {
  teams: GSHLTeam[];
  allTeams: GSHLTeam[];
  draftPicks: DraftPick[] | undefined;
  contracts: Contract[];
  players: Player[] | undefined;
  seasons?: Season[];
  gshlTeamId: string;
  selectedSeasonId: string;
  isLoading?: boolean;
  onSelectSeason?: (seasonId: string) => void;
}

export interface TeamDraftPickHistoryProps {
  view: TeamDraftView;
  currentTeam: GSHLTeam;
  teams: GSHLTeam[];
  seasons: Season[];
}

export interface ProcessedDraftPick {
  draftPick: DraftPick;
  originalTeam: GSHLTeam | undefined;
  isAvailable: boolean;
  selectedPlayer: Player | undefined;
}

export interface DraftPickItemProps {
  processedPick: ProcessedDraftPick;
  teams: GSHLTeam[];
}
