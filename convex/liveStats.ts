"use node";

import { v, type Infer } from "convex/values";
import { compareLiveStats } from "../scripts/src/hosted/live-stats.mjs";
import { leagueDay } from "../src/lib/utils/core/league-day";
import {
  parseLiveStatGames,
  planLiveStats,
} from "../src/lib/utils/domain/live-stat-plan";
import { errorSummary } from "../src/lib/utils/features/health-usage";
import { addDays } from "../src/lib/utils/features/roster-tenure";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { type liveStatCheck } from "./lib/liveStats";

const LIVE_MINUTES = 15;
const RETRY_MS = 15 * 60_000;

async function scheduledGames(date: string) {
  const response = await fetch(`https://api-web.nhle.com/v1/schedule/${date}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`NHL schedule request failed (${response.status}).`);
  return parseLiveStatGames(await response.json(), date);
}

type Check = Infer<typeof liveStatCheck>;

/** Runs one step and describes it, turning a failure into a recorded error. */
async function recorded(
  date: string,
  live: boolean,
  run: () => Promise<Pick<Check, "nhlRows" | "changes">>,
): Promise<Check> {
  const at = Date.now();
  let outcome: Pick<Check, "nhlRows" | "changes" | "error">;
  try {
    outcome = await run();
  } catch (error) {
    outcome = {
      error: errorSummary(error instanceof Error ? error.message : error),
    };
  }
  return {
    ...outcome,
    at,
    date,
    live,
    ms: Date.now() - at,
    memoryMb: Math.round(process.memoryUsage().rss / 1e6),
  };
}

/**
 * Runs the operator's live refresh here and records what it would change.
 * This is a rehearsal for replacing the operator PC; it cannot write stats.
 */
export const check = internalAction({
  args: {
    seasonId: v.id("seasons"),
    startedAt: v.number(),
    matchedThrough: v.optional(v.string()),
  },
  handler: async (ctx, { seasonId, startedAt, matchedThrough }) => {
    const today = leagueDay(startedAt);
    const caller = { query: ctx.runQuery.bind(ctx) };
    const checks: Check[] = [];
    let plan: ReturnType<typeof planLiveStats> | undefined;
    let matched: string | undefined;
    try {
      plan = planLiveStats({
        now: Date.now(),
        games: [
          ...(await scheduledGames(addDays(today, -1))),
          ...(await scheduledGames(today)),
        ],
        matchedThrough,
        liveMinutes: LIVE_MINUTES,
      });
    } catch (error) {
      checks.push(
        await recorded(today, false, () => {
          throw error;
        }),
      );
    }
    for (const date of [...(plan?.live ?? []), ...(plan?.finished ?? [])]) {
      const live = plan?.live.includes(date) ?? false;
      const result = await recorded(date, live, async () => {
        const { nhlRows, changes } = await compareLiveStats({
          caller,
          seasonId,
          date,
        });
        return { nhlRows, changes };
      });
      checks.push(result);
      if (!live && result.changes?.length === 0) matched = date;
    }
    await ctx.runMutation(internal.liveStatState.finish, {
      startedAt,
      nextAt: Math.max(plan?.nextAt ?? 0, Date.now() + RETRY_MS),
      matchedThrough: matched,
      checks,
    });
    return null;
  },
});
