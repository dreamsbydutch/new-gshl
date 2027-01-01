import { scheduledFunctionsEnabled } from "./lib/scheduling";
import { cronJobs } from "convex/server";
import { makeFunctionReference } from "convex/server";
import type { FunctionReference } from "convex/server";
import { internal } from "./_generated/api";

// Only production should opt in; unused dev backends stay idle.
const crons = cronJobs();
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.daily(
    "write matchup previews (Eastern daylight time)",
    { hourUTC: 8, minuteUTC: 0 },
    internal.matchupPreviews.scan,
    {},
  );
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.daily(
    "write matchup previews (Eastern standard time)",
    { hourUTC: 9, minuteUTC: 0 },
    internal.matchupPreviews.scan,
    {},
  );
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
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
// Each offer group sets its own deadline timer. This only recovers missed ones.
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.interval(
    "resolve due UFA offer groups",
    { hours: 1 },
    reconcileUfaOffers,
    {},
  );
// Finalizing a week queues its edition. This covers milestones and failed writing.
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.interval(
    "publish due GSHL Weekly editions",
    { hours: 1 },
    scanDueWeeklyEditionMilestones,
    {},
  );
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.daily(
    "sync NHL player bios",
    { hourUTC: 10, minuteUTC: 0 },
    internal.nhlPlayerBios.syncDaily,
    {},
  );

if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.daily(
    "refresh preseason power",
    { hourUTC: 7, minuteUTC: 15 },
    internal.standings.refreshPower,
    {},
  );

if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.interval(
    "collect RotoWire player news",
    { minutes: 10 },
    internal.playerNews.sync,
    {},
  );

if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
) {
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
if (
  process.env.GSHL_AUTOMATION_ENABLED === "true" &&
  scheduledFunctionsEnabled()
)
  crons.interval(
    "recover the stat worker",
    { minutes: 15 },
    internal.statWorkerState.tick,
    {},
  );

export default crons;
