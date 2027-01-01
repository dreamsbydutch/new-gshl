/**
 * Operator code that Convex actions may call. Convex imports this file, so its
 * type check never follows the operator package's own path aliases.
 */
export type HostedConvexCaller = {
  query: (reference: never, args: never) => Promise<unknown>;
  mutation: (reference: never, args: never) => Promise<unknown>;
};

export type LiveStatChange = { write: string; rows: number };

export type LiveStatCheck = {
  nhlRows: number;
  playerDays: number;
  /** Writes the refresh would have made. None of them reach the database. */
  changes: LiveStatChange[];
};

export function compareLiveStats(input: {
  caller: Pick<HostedConvexCaller, "query">;
  seasonId: string;
  date: string;
}): Promise<LiveStatCheck>;
