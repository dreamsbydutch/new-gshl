import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  HEALTH_STATS,
  standingsDifferences,
  statNumber,
} from "../../src/lib/utils/features/health-checks";
import type { Doc, Id } from "../_generated/dataModel";
import type { HealthReport } from "../../src/lib/types/app-health";
import { addDays } from "../../src/lib/utils/features/roster-tenure";
import { leagueDay } from "../../src/lib/utils/core/league-day";
import {
  dayStart,
  hourStart,
  mergeUsage,
} from "../../src/lib/utils/features/health-usage";
import { NHL_WEB_API, fetchFeedJson } from "../../src/lib/utils/core/http";

export const MINUTE = 60_000;

export const HOUR = 60 * MINUTE;

export const DAY = 24 * HOUR;

/** Recent days whose problems stay open until they are fixed. */
const ISSUE_DAYS = 14;

export const latestCheck = (db: QueryCtx["db"]) =>
  db.query("healthChecks").first();

export const collectorState = (db: QueryCtx["db"]) =>
  db.query("healthCollector").first();

export const pick = (row: Record<string, unknown>) =>
  Object.fromEntries(HEALTH_STATS.map((stat) => [stat, statNumber(row[stat])]));

export const updatedAt = (row: { updatedAt?: unknown }) =>
  typeof row.updatedAt === "number" ? row.updatedAt : 0;

// Data checks

export async function storedDay(
  db: QueryCtx["db"],
  seasonId: Id<"seasons">,
  date: string,
) {
  const [players, teams] = await Promise.all([
    db
      .query("playerDayStatLines")
      .withIndex("by_seasonId_date", (q) =>
        q.eq("seasonId", seasonId).eq("date", date),
      )
      .take(1000),
    db
      .query("teamDayStatLines")
      .withIndex("by_seasonId_date", (q) =>
        q.eq("seasonId", seasonId).eq("date", date),
      )
      .take(100),
  ]);
  return { date, players, teams };
}

export async function seasonResults(
  db: QueryCtx["db"],
  season: Doc<"seasons">,
  weeks: { id: string; number: string | number; type: string; end: string }[],
  teams: Doc<"teams">[],
  names: { id: string; name: string }[],
  today: string,
): Promise<Pick<HealthReport, "standings" | "unscored">> {
  const [matchups, ...lines] = await Promise.all([
    db
      .query("matchups")
      .withIndex("by_seasonId", (q) => q.eq("seasonId", season._id))
      .collect(),
    ...teams.map((team) =>
      db
        .query("teamSeasonStatLines")
        .withIndex("by_seasonId_seasonType_gshlTeamId", (q) =>
          q
            .eq("seasonId", season._id)
            .eq("seasonType", "RS")
            .eq("gshlTeamId", team._id),
        )
        .first(),
    ),
  ]);
  const name = (id: string) =>
    names.find((team) => team.id === id)?.name ?? "Unknown team";
  // Weekly finalization runs the Monday after the week ends.
  const finished = new Map(
    weeks
      .filter((week) => addDays(week.end, 2) < today)
      .map((week) => [week.id, week.number]),
  );
  return {
    standings: {
      checkedAt: Date.now(),
      differences: standingsDifferences({
        weekIds: new Set(
          weeks.filter((week) => week.type === "RS").map((week) => week.id),
        ),
        usesLegacyTies: season.usesLegacyTies,
        matchups,
        standings: lines.flatMap((line) =>
          line
            ? [
                {
                  teamId: line.gshlTeamId,
                  wins: line.teamW ?? 0,
                  losses: line.teamL ?? 0,
                  ties: line.teamT ?? 0,
                },
              ]
            : [],
        ),
      }),
    },
    unscored: matchups
      .filter((row) => !row.isComplete && finished.has(row.weekId))
      .map(
        (row) =>
          `Week ${finished.get(row.weekId)} ${name(row.awayTeamId)} at ${name(row.homeTeamId)}`,
      )
      .slice(0, 20),
  };
}

export async function recentDays(db: QueryCtx["db"], today: string) {
  const rows = await db
    .query("healthDays")
    .withIndex("by_date", (q) => q.gte("date", addDays(today, -ISSUE_DAYS)))
    .collect();
  return rows.map((row) => row.day);
}

export const fetchNhl = (path: string) =>
  fetchFeedJson(NHL_WEB_API + path, {
    attempts: 3,
    timeoutMs: 15_000,
    retryDelayMs: 1000,
    label: "NHL API",
    headers: {
      accept: "application/json",
      "user-agent": "GSHL-Health-Check/1.0",
    },
  });

export const openIncidents = (db: QueryCtx["db"]) =>
  db
    .query("healthIncidents")
    .withIndex("by_resolvedAt", (q) => q.eq("resolvedAt", undefined))
    .take(100);

export async function pruneChecks(ctx: MutationCtx, now: number) {
  const [days, incidents] = await Promise.all([
    ctx.db
      .query("healthDays")
      .withIndex("by_date", (q) =>
        q.lte("date", addDays(leagueDay(), -2 * ISSUE_DAYS)),
      )
      .take(20),
    ctx.db
      .query("healthIncidents")
      .withIndex("by_resolvedAt", (q) =>
        q.gte("resolvedAt", 0).lte("resolvedAt", now - 30 * DAY),
      )
      .take(50),
  ]);
  for (const row of [...days, ...incidents]) await ctx.db.delete(row._id);
}

/** Combine a finished UTC day into one row and drop expired history. */
export async function rollUpDay(ctx: MutationCtx, start: number, now: number) {
  const hours = await ctx.db
    .query("healthUsage")
    .withIndex("by_period_start", (q) =>
      q
        .eq("period", "hour")
        .gte("start", start)
        .lte("start", start + DAY - 1),
    )
    .collect();
  const saved = await ctx.db
    .query("healthUsage")
    .withIndex("by_period_start", (q) =>
      q.eq("period", "day").eq("start", start),
    )
    .unique();
  if (hours.length) {
    const value = {
      period: "day" as const,
      start,
      missedMs: hours.reduce((sum, hour) => sum + hour.missedMs, 0),
      rows: mergeUsage(...hours.map((hour) => hour.rows)),
    };
    if (saved) await ctx.db.replace(saved._id, value);
    else await ctx.db.insert("healthUsage", value);
  }
  for (const [period, before] of [
    ["hour", hourStart(now) - 3 * DAY],
    ["day", dayStart(now) - 40 * DAY],
  ] as const) {
    const expired = await ctx.db
      .query("healthUsage")
      .withIndex("by_period_start", (q) =>
        q.eq("period", period).gte("start", 0).lte("start", before),
      )
      .take(48);
    for (const row of expired) await ctx.db.delete(row._id);
  }
}

export function publicIncident(row: Doc<"healthIncidents">) {
  const { key, area, severity, title, detail } = row;
  const { firstSeenAt, lastSeenAt, resolvedAt } = row;
  return {
    key,
    area,
    severity,
    title,
    detail,
    firstSeenAt,
    lastSeenAt,
    resolvedAt,
  };
}
