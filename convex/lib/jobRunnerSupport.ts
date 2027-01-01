
import { makeFunctionReference } from "convex/server";
import type { FunctionReference } from "convex/server";

export const mutationRef = (name: string) =>
  makeFunctionReference<"mutation">(name) as unknown as FunctionReference<
    "mutation",
    "internal",
    Record<string, unknown>,
    unknown
  >;

export const actionRef = (name: string) =>
  makeFunctionReference<"action">(name) as unknown as FunctionReference<
    "action",
    "internal",
    Record<string, unknown>,
    unknown
  >;

export function targetTable(jobName: string) {
  switch (jobName) {
    case "season-stat-aggregation":
      return "playerDayStatLines";
    case "player-rating-rebuild":
      return "playerTotalStatLines";
    case "team-rating-rebuild":
      return "teamSeasonStatLines";
    case "power-rating-rebuild":
      return "teamWeekStatLines";
    case "standings-backfill":
      return "matchups";
    case "lineup-recalculation":
      return "playerDayStatLines";
    default:
      return null;
  }
}

/** Sites a background job may read directly. */
export const JOB_SOURCE_SITES = [
  "nhle.com",
  "nhl.com",
  "hockey-reference.com",
  "puckpedia.com",
  "yahoo.com",
  "yahooapis.com",
] as const;

export const MAX_JOB_SOURCE_BYTES = 20 * 1024 * 1024;
