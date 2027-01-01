export interface DraftPickEntrySkeletonProps {
  emphasis?: "high" | "medium" | "none";
}

export interface DraftPlayerTableSkeletonProps {
  compact?: boolean;
}

export interface MockDraftSkeletonProps {
  compact?: boolean;
}

export interface DraftPickListSkeletonProps {
  showHeader?: boolean;
}

export interface TableRowsSkeletonProps {
  columns: number;
  rows?: number;
}

export interface RouteLoadingProps {
  children: React.ReactNode;
  label?: string;
}

export interface ScheduleColumnHeaderSkeletonProps {
  variant: "team" | "week";
}

export interface StandingsGroupSkeletonProps {
  rows?: number;
}

export interface BracketColumnSkeletonProps {
  cards: number;
}

export interface PlayerCardSkeletonProps {
  wide?: boolean;
}

export interface LineupRowSkeletonProps {
  players?: number;
}

export interface TeamsToggleSkeletonProps {
  className?: string;
}

export interface WeeksToggleSkeletonProps {
  className?: string;
}
