import { automationEnabled } from "./lib/scheduling";
import { cronJobs } from "convex/server";
import { makeFunctionReference } from "convex/server";
import type { FunctionReference } from "convex/server";
import { internal } from "./_generated/api";

// Only production should opt in; unused dev backends stay idle.
const crons = cronJobs();
if (automationEnabled())
  crons.daily(
    "write matchup previews (Eastern daylight time)",
    { hourUTC: 8, minuteUTC: 0 },
    internal.matchupPreviews.scan,
    {},
  );
if (automationEnabled())
  crons.daily(
    "write matchup previews (Eastern standard time)",
    { hourUTC: 9, minuteUTC: 0 },
    internal.matchupPreviews.scan,
    {},
  );
if (automationEnabled())
  crons.interval(
    "deliver due notifications",
    { minutes: 5 },
    internal.notificationScanner.scan,
    {},
  );
const reconcileUfaOffers = makeFunctionReference<"mutation">(
  "ufa:reconcileDueGroups",
) as unknown as FunctionReference<
  "mutation",
  "internal",
  Record<string, never>,
  unknown
>;
const scanDueWeeklyEditionMilestones = makeFunctionReference<"mutation">(
  "weeklyEditions:scanDueMilestones",
) as unknown as FunctionReference<
  "mutation",
  "internal",
  Record<string, never>,
  unknown
>;
const refreshStoredLists = makeFunctionReference<"mutation">(
  "storedLists:refresh",
) as unknown as FunctionReference<
  "mutation",
  "internal",
  Record<string, never>,
  unknown
>;
// Each offer group sets its own deadline timer. This only recovers missed ones.
if (automationEnabled())
  crons.interval(
    "resolve due UFA offer groups",
    { hours: 1 },
    reconcileUfaOffers,
    {},
  );
// Bids, signings, trades and new owner ladders refresh odds themselves. This
// catches rating updates and manual corrections.
if (automationEnabled())
  crons.interval(
    "refresh open UFA offer odds",
    { hours: 1 },
    internal.ufa.refreshOdds,
    {},
  );
// Finalizing a week queues its edition. This covers milestones and failed writing.
if (automationEnabled())
  crons.interval(
    "publish due GSHL Weekly editions",
    { hours: 1 },
    scanDueWeeklyEditionMilestones,
    {},
  );
if (automationEnabled())
  crons.daily(
    "sync NHL player bios",
    { hourUTC: 10, minuteUTC: 0 },
    internal.nhlPlayerBios.syncDaily,
    {},
  );

// Player, contract and rating changes update these lists themselves. This
// corrects edits made outside the app and runs after the player bios.
if (automationEnabled())
  crons.daily(
    "rebuild player and free agent lists",
    { hourUTC: 11, minuteUTC: 15 },
    refreshStoredLists,
    {},
  );

if (automationEnabled())
  crons.daily(
    "refresh preseason power",
    { hourUTC: 7, minuteUTC: 15 },
    internal.standings.refreshPower,
    {},
  );

if (automationEnabled())
  crons.interval(
    "collect RotoWire player news",
    { minutes: 10 },
    internal.playerNews.sync,
    {},
  );

if (automationEnabled())
  crons.interval(
    "sync hockey talent ratings to players",
    { minutes: 15 },
    internal.hockeyRatings.sync,
    {},
  );

if (automationEnabled()) {
  crons.interval(
    "record function health",
    { minutes: 10 },
    internal.health.collect,
    {},
  );
  // During games, after the last ones finish, and before the morning refresh.
  crons.cron(
    "check today's data",
    "0 1,4,12,20 * * *",
    internal.health.check,
    {},
  );
  // After the morning refresh has rechecked the previous two days.
  crons.daily(
    "check recent data",
    { hourUTC: 16, minuteUTC: 30 },
    internal.health.check,
    { deep: true },
  );
}

// Stat cycles schedule each other. This only restarts a broken chain.
if (automationEnabled())
  crons.interval(
    "recover the stat worker",
    { minutes: 15 },
    internal.statWorkerState.tick,
    {},
  );

export default crons;
