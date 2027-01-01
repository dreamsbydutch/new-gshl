import type { Diagnostics } from "./web-traffic";

export type HealthSeverity = "critical" | "warning";
export type HealthArea =
  | "stats"
  | "rosters"
  | "totals"
  | "standings"
  | "publishing"
  | "worker"
  | "functions"
  | "website";

export type HealthIssue = {
  key: string;
  area: HealthArea;
  severity: HealthSeverity;
  title: string;
  detail: string;
};
/** A data problem with the span over which checks kept finding it. */
export type HealthIncident = HealthIssue & {
  firstSeenAt: number;
  lastSeenAt: number;
  resolvedAt?: number;
};

export type HealthGame = {
  id: number;
  label: string;
  startsAt: number;
  phase: "upcoming" | "live" | "final";
};
export type OfficialLine = {
  nhlId: string;
  name: string;
  goalie: boolean;
  game: HealthGame;
  stats: Record<string, number>;
};
export type StoredLine = {
  playerId: string;
  name: string;
  nhlId: string | null;
  teamId: string;
  goalie: boolean;
  starter: boolean;
  played: boolean;
  updatedAt: number;
  stats: Record<string, number | null>;
};
export type StoredTeamDay = {
  teamId: string;
  updatedAt: number;
  stats: Record<string, number | null>;
};

export type StatDifference = {
  playerId: string;
  name: string;
  teamId: string;
  game: string;
  /** "Stat line" means the whole line is missing or should not exist. */
  stat: string;
  stored: number | null;
  official: number | null;
};
export type TeamTotalDifference = {
  teamId: string;
  stat: string;
  stored: number | null;
  expected: number;
};
export type HealthDay = {
  date: string;
  checkedAt: number;
  /** A finalized scoring week ignores later NHL corrections by design. */
  closed: boolean;
  games: number;
  finals: number;
  live: number;
  players: number;
  checked: number;
  differing: number;
  differences: StatDifference[];
  missingLines: number;
  unlinked: string[];
  inPlay: { players: number; stored: number; since: number | null };
  totals: TeamTotalDifference[];
};

export type RosterGrid = {
  dates: string[];
  capacity: number | null;
  /** Null means no roster was expected or the day was not checked. */
  teams: { id: string; name: string; counts: (number | null)[] }[];
};
export type RosterState = "ok" | "short" | "missing" | "none";
export type StandingsDifference = {
  teamId: string;
  stored: string;
  expected: string;
};
export type PublishedSource = {
  key: string;
  label: string;
  at: number | null;
  /** Hours the source may age before it counts as late. */
  maxAgeHours: number;
};
export type HealthReport = {
  season: string | null;
  seasonId: string | null;
  rosters: RosterGrid;
  standings: { checkedAt: number; differences: StandingsDifference[] } | null;
  unscored: string[];
  sources: PublishedSource[];
  nhlMs: number | null;
};

export type UsageSource =
  | "browser"
  | "server"
  | "cron"
  | "scheduled"
  | "action"
  | "cli";
export type UsageRow = {
  fn: string;
  source: UsageSource;
  calls: number;
  errors: number;
  cached: number;
  ioBytes: number;
  egressBytes: number;
  ms: number;
  maxMs: number;
  /** Call counts by latency bucket. See LATENCY_BUCKETS. */
  latency: number[];
  /** Calls that used most of a transaction read limit. */
  heavy: number;
  conflicts: number;
  lastAt: number;
  lastErrorAt?: number;
  lastError?: string;
};
export type UsageWindow = {
  start: number;
  missedMs: number;
  rows: UsageRow[];
};
export type CronRun = {
  fn: string;
  lastAt: number;
  lastOkAt?: number;
  lastMs: number;
  error?: string;
};
export type BilledMetric = {
  key: string;
  unit: string;
  day: number;
  month: number;
};
export type BilledUsage = { complete: boolean; metrics: BilledMetric[] };
export type UsageRange = "24h" | "7d" | "30d";
export type UsagePoint = {
  start: number;
  missedMs: number;
  calls: number;
  ioBytes: Record<UsageSource, number>;
  egressBytes: Record<UsageSource, number>;
};
export type UsageReport = {
  hourly: boolean;
  points: UsagePoint[];
  rows: UsageRow[];
  crons: UsageRow[];
};

export type WorkerState = {
  status: "running" | "success" | "failed";
  startedAt: number;
  at: number;
  okAt?: number;
  liveGames: boolean;
  error?: string;
};
export type CollectorState = {
  configured: boolean;
  at: number;
  okAt?: number;
  error?: string;
  crons: CronRun[];
  billed?: BilledUsage;
  billedAt?: number;
};
export type HealthOverview = {
  check: {
    at: number | null;
    runningSince: number | null;
    error: string | null;
    report: HealthReport | null;
  };
  days: HealthDay[];
  open: HealthIncident[];
  resolved: HealthIncident[];
  collector: CollectorState | null;
  worker: WorkerState | null;
  lastStatWriteAt: number | null;
  jobs: {
    failed: { name: string; at: number; error: string }[];
    waitingTaskSince: number | null;
    marketDeadline: number | null;
  };
};
export type CronHealth = {
  fn: string;
  label: string;
  schedule: string;
  state: "ok" | "late" | "failing" | "unknown";
  lastAt: number | null;
  runs: number;
  errors: number;
  averageMs: number | null;
  error?: string;
};

/** Browser-measured transfers for one group of same-origin requests. */
export type RequestSample = {
  route: string;
  count: number;
  bytes: number;
  ms: number;
  slowest: number;
  failed: number;
};
export type RequestReport =
  | { status: "ready"; rows: RequestSample[]; limited: boolean }
  | { status: "error" | "unconfigured" };
/** Browser measurements for the dashboard, read through the admin API. */
export type SiteHealth = {
  diagnostics: Diagnostics;
  requests: RequestReport;
};
export type HealthTab = "data" | "rosters" | "functions" | "egress" | "speed";
export type HealthState = "ok" | HealthSeverity | "unknown";
export type HealthTile = {
  key: string;
  label: string;
  value: string;
  detail: string;
  state: HealthState;
  tab: HealthTab;
};
export type UsageGroup = "browsers" | "operator" | "background";
export type UsageMeasure = "ioBytes" | "egressBytes";
export type UsageChartPoint = { start: number } & Record<UsageGroup, number>;
/** Everything the admin health page renders. */
export type HealthDashboard = {
  now: number;
  overview: HealthOverview;
  issues: HealthIncident[];
  tiles: HealthTile[];
  crons: CronHealth[];
  usage: UsageReport | undefined;
  range: UsageRange;
  setRange: (range: UsageRange) => void;
  site: SiteHealth | null;
  probes: ProbeResult[] | null;
  checking: boolean;
  checkError: string | null;
  runCheck: () => void;
};
export type ProbeResult = {
  route: string;
  label: string;
  ok: boolean;
  status: number | null;
  ms: number;
};
