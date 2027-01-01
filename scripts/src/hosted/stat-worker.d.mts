/**
 * Operator code that Convex actions may call. Convex imports this file, so its
 * type check never follows the operator package's own path aliases.
 */
export type HostedConvexCaller = {
  query: (reference: never, args: never) => Promise<unknown>;
  mutation: (reference: never, args: never) => Promise<unknown>;
};

export type StatCheckpoint = {
  lastNhlSyncAt?: number;
  lastYahooSyncAt?: number;
  lockedRosterDates?: string[];
  reconciledThrough?: string;
  morningRecheckOn?: string;
  nightlyCompletedThrough?: string;
  nightlyGameDayThrough?: string;
  nightlyRetry?: { date: string; failures: number; retryAt: number };
};

export type StatStage =
  | "weekly rollover"
  | "current rosters"
  | "NHL stats"
  | "season totals"
  | "NHL season stats"
  | "past lineups"
  | "open weeks";

export type StatStageResult = {
  stage: StatStage;
  date: string;
  ms: number;
  memoryMb: number;
  error?: string;
  /** Practice only: writes the stage would have made. None are sent. */
  changes?: { write: string; rows: number }[];
};

export type StatSeason = {
  seasonId: string;
  leagueId: string;
  startDate: string;
  endDate: string;
  nhlEndDate: string;
};

type Common = {
  caller: HostedConvexCaller;
  season: StatSeason;
  checkpoint: StatCheckpoint;
  /** False rehearses every stage and sends no writes. */
  apply: boolean;
  /** Saves rows somewhere safe before they are deleted. */
  backup: (name: string, text: string) => Promise<void>;
};

export function runHostedStatCycle(
  input: Common & {
    now: number;
    /** No new stage starts after this. */
    deadline: number;
    /** Consecutive failed cycles before this one. */
    priorFailures: number;
    save: (checkpoint: StatCheckpoint) => Promise<void>;
  },
): Promise<{
  liveGames: boolean;
  complete: boolean;
  failures: string[];
  stages: StatStageResult[];
  nextAt: number;
}>;

/** Runs one stage for one date without sending any write. */
export function rehearseStatStage(
  input: Omit<Common, "apply" | "backup"> & { stage: StatStage; date: string },
): Promise<StatStageResult>;
