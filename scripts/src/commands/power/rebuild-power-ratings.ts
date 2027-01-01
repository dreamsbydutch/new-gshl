import {
  getArgValue,
  hasFlag,
  toBoolean,
} from "@gshl-lib/ranking/player-rating-support";
import { rebuildPowerRatings } from "../../domains/power/rebuild-power";

type RebuildPowerOptions = Required<Parameters<typeof rebuildPowerRatings>[0]>;

const HELP_TEXT = `
Usage:
  npm run power:rebuild -- --season-id <id>
  npm run power:rebuild -- --season-ids <list>
  npm run power:rebuild -- --all-seasons
  npm run power:rebuild -- --season-id <id> --apply

Options:
  --season-id <id>      Optional single season id.
  --season-ids <list>   Optional comma-separated season ids.
  --all-seasons         Rebuild every season in chronological order.
  --apply               Write power and matchup updates back to Convex.
  --week-types <list>   Optional comma-separated week types.
  --season-type <type>  Optional legacy seasonType filter.
  --after-week-id <id>  Publish power only after this ended week; preserve older entering snapshots.
  --log <true|false>    Enable or disable console logging. Default: true.
  --help                Show this message and exit.
`.trim();

function parseList(value: string | undefined): string[] {
  return String(value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function log(options: RebuildPowerOptions, message: string): void {
  if (options.logToConsole) {
    console.log(`[power:rebuild] ${message}`);
  }
}

function parseOptions(args: string[]): RebuildPowerOptions {
  if (hasFlag(args, "--help")) {
    console.log(HELP_TEXT);
    process.exit(0);
  }

  const seasonIds = Array.from(
    new Set([
      ...parseList(getArgValue(args, "--season-ids")),
      ...parseList(getArgValue(args, "--season-id")),
    ]),
  );
  const allSeasons = hasFlag(args, "--all-seasons");
  if (!seasonIds.length && !allSeasons) {
    throw new Error(
      "[power:rebuild] --season-id, --season-ids, or --all-seasons is required.",
    );
  }

  return {
    seasonIds,
    allSeasons,
    apply: hasFlag(args, "--apply"),
    weekTypes: parseList(getArgValue(args, "--week-types")),
    seasonType: String(getArgValue(args, "--season-type") ?? "").trim(),
    logToConsole: toBoolean(getArgValue(args, "--log"), true),
    afterWeekId: String(getArgValue(args, "--after-week-id") ?? "").trim(),
  };
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  if (!options.apply) {
    log(
      options,
      "Dry-run mode: pass --apply to write TeamWeekStatLine, TeamSeasonStatLine, and Matchup updates.",
    );
  }

  const { seasonIds, summaries } = await rebuildPowerRatings(options);

  console.log(
    JSON.stringify(
      {
        seasonIds,
        apply: options.apply,
        summaries,
      },
      null,
      2,
    ),
  );
}

void main().catch((error: unknown) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error(message);
  process.exitCode = 1;
});
