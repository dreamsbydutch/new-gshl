import { parseArgs } from "node:util";
import { env } from "../../env";
import { runDueWeeklyRollovers } from "../../domains/yahoo/run-due-rollovers";

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean" },
      apply: { type: "boolean" },
      "allow-outside-window": { type: "boolean" },
      "season-id": { type: "string" },
      "reconciled-through": { type: "string" },
      "morning-recheck-on": { type: "string" },
      "locked-roster-dates": { type: "string" },
    },
  });
  if (values.help) {
    console.log(
      "Weekly rollover after final NHL imports. Dry run by default.\n--season-id ID --reconciled-through YYYY-MM-DD --morning-recheck-on YYYY-MM-DD --locked-roster-dates DATE,DATE [--apply] [--allow-outside-window]\nUses the explicit CONVEX_PROD_URL and CONVEX_SERVER_SECRET supplied by the Yahoo cycle.\nRechecks the full ended matchup for NHL corrections, rebuilds results, power and standings (season/career aggregates at final handoff), then refreshes provisionally from 03:00 Toronto; at/after noon it freezes stats and hands the week to the Press Box.\n--allow-outside-window permits an explicit operator catch-up after daytime hours; scheduled cycles never pass it.",
    );
    return;
  }
  if (!values["season-id"] || !env.CONVEX_PROD_URL || !env.CONVEX_SERVER_SECRET)
    throw new Error(
      "Explicit season, production URL and server credential required",
    );
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const part = (key: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === key)!.value;
  if (
    !values["allow-outside-window"] &&
    (Number(part("hour")) < 3 || Number(part("hour")) > 22)
  ) {
    console.log("Outside the daytime window; no weekly work applied.");
    return;
  }
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  await runDueWeeklyRollovers({
    seasonId: values["season-id"],
    today,
    provisional: Number(part("hour")) < 12,
    apply: !!values.apply,
    reconciledThrough: values["reconciled-through"],
    morningRecheckOn: values["morning-recheck-on"],
    lockedRosterDates: (values["locked-roster-dates"] ?? "")
      .split(",")
      .filter(Boolean),
  });
}

void main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Unknown rollover error";
  console.error(
    env.CONVEX_SERVER_SECRET
      ? message.split(env.CONVEX_SERVER_SECRET).join("[redacted]")
      : message,
  );
  console.error(
    "Weekly rollover failed; no completion checkpoint was advanced for unfinished weeks. Inspect the preceding stage output.",
  );
  process.exitCode = 1;
});
