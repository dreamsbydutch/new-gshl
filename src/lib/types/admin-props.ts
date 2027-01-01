import type {
  TradeVerdict,
  EvaluatedTradeSide,
  EvaluatedTrade,
} from "../utils/features/trade-evaluation";
import type { TradeAsset } from "../utils/features/trade-values";
import type { AdminAssetFilterScope } from "./trades";
import type {
  HealthDashboard,
  HealthDay,
  HealthState,
  HealthIncident,
  HealthTab,
  TrafficDashboard,
  Diagnostics,
  TrafficList,
  TrafficReport,
  TrafficBucket,
} from "./index";
import type { ReactNode } from "react";

export interface AdminLayoutProps {
  children: React.ReactNode;
}

export interface VerdictBannerProps {
  verdict: TradeVerdict;
  sideA: EvaluatedTradeSide;
  sideB: EvaluatedTradeSide;
}

export interface AssetBreakdownListProps {
  assets: TradeAsset[];
  contractedAssetIds: Set<string>;
  sideLabel: string;
  onRemove?: (assetId: string) => void;
}

export interface CustomAssetPickerProps {
  assets: TradeAsset[];
  draftYears: string[];
  contractedAssetIds: Set<string>;
  franchiseByAsset: Map<string, string>;
  franchiseNameById: Map<string, string>;
  sideLabel: string;
  scope: AdminAssetFilterScope;
  query: string;
  hasFranchise: boolean;
  onScopeChange: (scope: AdminAssetFilterScope) => void;
  onQueryChange: (query: string) => void;
  onAdd: (assetId: string) => void;
}

export interface RecordedTradeCardProps {
  trade: EvaluatedTrade;
  contractedAssetIds: Set<string>;
  onLoad: (trade: EvaluatedTrade) => void;
}

export interface HealthDataProps {
  data: HealthDashboard;
}

export interface HealthEgressProps {
  data: HealthDashboard;
}

export interface HealthFunctionsProps {
  data: HealthDashboard;
}

export interface HealthRostersProps {
  data: HealthDashboard;
}

export interface HealthSpeedProps {
  data: HealthDashboard;
}

export interface HealthStateIconProps {
  state: HealthState;
  /** Shown beside the icon. Otherwise the state is read aloud only. */
  label?: string;
  size?: number;
}

export interface HealthProblemsProps {
  issues: HealthIncident[];
  now: number;
  onOpen: (tab: HealthTab) => void;
}

export interface HealthTilesProps {
  tiles: HealthDashboard["tiles"];
  onOpen: (tab: HealthTab) => void;
}

export interface HealthTableProps {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: { key: string; cells: ReactNode[] }[];
  empty: string;
  limit?: number;
}

export interface HealthVisitorsProps {
  site: TrafficDashboard;
  hourly: boolean;
}

export interface TrafficActivityProps {
  data: Extract<Diagnostics, { status: "ready" }>;
}

export interface TrafficPathsProps {
  data: Extract<Diagnostics, { status: "ready" }>;
}

export interface DistributionProps {
  rows: TrafficList | undefined;
  title: string;
  total: number;
}

export interface TrafficAudienceProps {
  groups: Extract<TrafficReport, { status: "ready" }>["breakdowns"];
  total: number;
}

export interface TrafficBarProps {
  value: number;
  max: number;
  /** Omit when the number is already written beside the bar. */
  label?: string;
}

export interface TrafficBreakdownProps {
  title: string;
  rows: TrafficList | undefined;
  unit?: string;
  total?: number;
}

export interface TrafficPerformanceProps {
  data: Extract<Diagnostics, { status: "ready" }>;
}

export interface TrafficErrorsProps {
  data: Extract<Diagnostics, { status: "ready" }>;
}

export interface TrafficTrendProps {
  days: TrafficBucket[];
  previous?: TrafficBucket[];
  hourly: boolean;
}

export interface DayStatusProps {
  day: HealthDay;
}

export interface HealthToggleProps<Key extends string> {
  label: string;
  options: readonly (readonly [Key, string])[];
  value: Key;
  onChange: (value: Key) => void;
}
