import { ConvexError } from "convex/values";
import type { PaginationOptions } from "convex/server";

/** Most players one browser request may name. */
export const MAX_PLAYER_IDS = 1000;
/** Most players one request may read full season histories for. */
export const MAX_HISTORY_PLAYERS = 100;
/** Most teams one request may name. */
export const MAX_TEAM_IDS = 100;

/** Distinct ids, refusing lists longer than the screens ever send. */
export function boundedIds<T extends string>(
  ids: readonly T[],
  max: number,
  label: string,
): T[] {
  const unique = [...new Set(ids)];
  if (unique.length > max)
    throw new ConvexError(`Request at most ${max} ${label} at once.`);
  return unique;
}

/** Keep a browser from asking for an unbounded page. */
export function boundedPage(
  options: PaginationOptions,
  max: number,
): PaginationOptions {
  const size = Number.isFinite(options.numItems)
    ? Math.floor(options.numItems)
    : 1;
  return { ...options, numItems: Math.min(Math.max(size, 1), max) };
}
