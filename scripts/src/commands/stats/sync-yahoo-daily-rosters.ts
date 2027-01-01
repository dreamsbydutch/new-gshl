import { parseArgs } from "node:util";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configureConvexTarget } from "../../integrations/data/convex-store";
import {
  fetchDailyYahooRoster,
  closeYahooBrowserSession,
} from "../../integrations/yahoo/daily-roster";
import { applyYahooBrowserArgOverrides } from "../../domains/yahoo/matchup-utils";
import { syncDailyRosters } from "../../domains/yahoo/sync-daily-rosters";
import { backupSupersededYahooDays } from "../../integrations/yahoo/superseded-roster-backup";

const HELP = `Usage: npm.cmd run stats:sync-yahoo-daily-rosters -- --target production --league-id 44541

Creates/patches one day's roster metadata from active scoring Yahoo teams, then optionally
runs the NHL daily stats sync. Defaults to a dry run and today in America/Toronto.
Yahoo supplies team membership, eligibility and daily slot; NHL supplies stats.

  --target production|development  Required explicit Convex environment.
  --league-id ID                   Required current Yahoo league ID.
  --season-id ID                   Canonical or legacy GSHL season ID. Uses its week calendar.
  --date YYYY-MM-DD                Optional date in the current Yahoo season.
  --apply                         Apply only after reviewing a dry run.
  --superseded-backup-dir PATH        Back up superseded days and their empty weeks outside workspace/OneDrive, then delete exact rows.
  --sync-nhl                      After roster apply, refresh NHL stats for this date.
  --nhl-only                      Refresh NHL stats/rollups from stored rosters; never scrape Yahoo.
  --refresh-open-weeks            Recheck prior days of all unfinalized matchups for NHL corrections.
  --correction-week-limit N       Optionally bound correction work to the latest 1..4 open matchups.
  --current-rosters               Refresh today's ownership, eligibility, optimizer and buyouts.
  --aggregate                     Rebuild season rollups after this date's import (also for backfills).
  --aggregate-mode frequent|overnight  Frequent: day/week stats and ratings. Overnight: season and career totals too.
  --season-periods-only           Refresh season grades, award races and careers from stored days.
  --summary                       Print counts and conflicts instead of all roster-day payloads.
  --daily-pipeline                Run NHL sync, current rosters, optimizer, buyouts and six season rollups.
                                  Current Toronto date only; includes --sync-nhl.
  --browser-fallback true|false    Use the existing Yahoo browser transport.
  --browser-headless true|false    Browser mode (default true for this command).
  --browser-path PATH             Browser executable.
  --browser-user-data-dir PATH    Existing authenticated Yahoo profile.
  --browser-wait-ms MS             Browser login timeout.
  --browser-import-cookie true|false
  --help                          Show help without reading live data.

No stats or Player ownership fields are written by the roster phase. Missing Yahoo
IDs may be filled from a unique exact full-name match; existing IDs are never replaced. Unmatched
Yahoo IDs, duplicate identities and missing existing days block all roster writes.
Missing rows block writes unless --superseded-backup-dir enables backed-up deletion. Whole-league reads
finish before writes start. Interrupted applies may be rerun safely.
`;

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean" },
      apply: { type: "boolean" },
      "superseded-backup-dir": { type: "string" },
      "sync-nhl": { type: "boolean" },
      "nhl-only": { type: "boolean" },
      "season-periods-only": { type: "boolean" },
      "refresh-open-weeks": { type: "boolean" },
      "correction-week-limit": { type: "string" },
      "daily-pipeline": { type: "boolean" },
      "current-rosters": { type: "boolean" },
      aggregate: { type: "boolean" },
      "aggregate-mode": { type: "string", default: "frequent" },
      summary: { type: "boolean" },
      target: { type: "string" },
      "league-id": { type: "string" },
      "season-id": { type: "string" },
      date: { type: "string" },
      "browser-fallback": { type: "string" },
      "browser-headless": { type: "string" },
      "browser-path": { type: "string" },
      "browser-user-data-dir": { type: "string" },
      "browser-wait-ms": { type: "string" },
      "browser-import-cookie": { type: "string" },
    },
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  const aggregateMode = values["aggregate-mode"];
  if (aggregateMode !== "frequent" && aggregateMode !== "overnight")
    throw new Error("--aggregate-mode must be frequent or overnight.");
  const correctionWeekLimit =
    values["correction-week-limit"] === undefined
      ? undefined
      : Number(values["correction-week-limit"]);
  if (
    correctionWeekLimit !== undefined &&
    (!Number.isSafeInteger(correctionWeekLimit) ||
      correctionWeekLimit < 1 ||
      correctionWeekLimit > 4)
  )
    throw Error("--correction-week-limit must be 1..4.");
  if (values.target !== "production" && values.target !== "development")
    throw new Error("Specify --target production|development.");
  const leagueId = values["league-id"] ?? "";
  if (!/^\d+$/.test(leagueId))
    throw new Error("Specify a numeric --league-id.");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date = values.date ?? today;
  if ((values["daily-pipeline"] || values["current-rosters"]) && date !== today)
    throw new Error(
      "Current-roster maintenance requires today's Toronto date; use --sync-nhl --aggregate for backfills.",
    );
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    throw new Error("--date must be a valid YYYY-MM-DD date.");
  }
  configureConvexTarget(values.target);
  process.env.YAHOO_BROWSER_HEADLESS ??= "true";
  applyYahooBrowserArgOverrides(process.argv.slice(2));
  const backupDirectory = values["superseded-backup-dir"];
  await syncDailyRosters(
    {
      target: values.target,
      leagueId,
      seasonId: values["season-id"],
      today,
      date,
      apply: !!values.apply,
      summary: values.summary,
      nhlOnly: values["nhl-only"],
      syncNhl: values["sync-nhl"],
      currentRosters: values["current-rosters"],
      dailyPipeline: values["daily-pipeline"],
      aggregate: values.aggregate,
      aggregateMode,
      refreshOpenWeeks: values["refresh-open-weeks"],
      correctionWeekLimit,
      seasonPeriodsOnly: values["season-periods-only"],
    },
    {
      fetchRoster: fetchDailyYahooRoster,
      backup: backupDirectory
        ? (input) =>
            backupSupersededYahooDays({
              ...input,
              workspaceRoot: resolve(
                dirname(fileURLToPath(import.meta.url)),
                "../../../..",
              ),
              backupDirectory,
            })
        : undefined,
    },
  );
}

void main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Daily roster sync failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => closeYahooBrowserSession());
