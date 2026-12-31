import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import Database from "better-sqlite3";
import {
  isPlayoffSeasonType,
  marketVersion,
} from "../../../../src/lib/utils/domain/rating-versions";
import { resolveArchiveDbPath } from "../../integrations/data/sqlite-player-day-archive";
import type { DatabaseRecord } from "../../integrations/data/records";
import { playedDay } from "../../domains/ranking/player-day-grade";
import { marketForYear, periodValue } from "../../runtime/fantasy-market";
import { skaterKeys } from "../../runtime/nhl-fantasy-impact";
import {
  createDayMarket,
  goalieWinWeight,
  type HistoricalDay,
} from "../../runtime/player-day-grade";
import {
  fitPositions,
  periodScorer,
  type Observation,
} from "../../runtime/player-period-grade";

const HELP = `Refit the frozen player day pools and week curves from local history.
Reads the day archive and season snapshots. It never contacts Convex.

  --snapshots DIR  Required. seasons.json plus YEAR.json files holding "weeks"
                   and "playerWeekStatLines".
  --write          Replace the reference files. Default: print the new curves.`;
const DAY_SEASONS = [2024, 2025, 2026];
const WEEK_SEASONS = [2021, 2022, 2023, 2024, 2025];
const runtime = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../runtime",
);
const json = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;

type Season = { year: unknown; categories: string[] };
type Snapshot = Record<"weeks" | "playerWeekStatLines", DatabaseRecord[]>;

/** Rescore stored week lines, since their Rating may predate this formula. */
function weekCurves(directory: string) {
  const seasons = json<Season[]>(path.join(directory, "seasons.json"));
  const phases: Record<"RS" | "PO", Observation[]> = { RS: [], PO: [] };
  for (const year of WEEK_SEASONS) {
    const season = seasons.find((s) => Number(s.year) === year);
    if (!season) throw Error(`Missing season ${year}`);
    const market = marketForYear(year, season.categories);
    const observe = periodScorer(year, season.categories);
    const { weeks, playerWeekStatLines } = json<Snapshot>(
      path.join(directory, `${year}.json`),
    );
    const types = new Map(weeks.map((w) => [w._id, w.weekType]));
    for (const row of playerWeekStatLines) {
      const starts = Number(row.GS);
      const raw = Object.fromEntries(
        skaterKeys.map((key) => [key, Number(row[key] ?? 0)]),
      );
      const Rating =
        row.posGroup === "G"
          ? 0
          : 100 *
            periodValue(
              { ...raw, P: raw.G! + raw.A! },
              row.posGroup === "F" ? starts : 0,
              row.posGroup === "D" ? starts : 0,
              0,
              market,
              "week",
            );
      const observation = observe(
        {
          ...row,
          Rating,
          ratingAppearances: starts,
          ratingVersion: marketVersion("playerWeekStatLines"),
        },
        "week",
      );
      const weekType = types.get(row.weekId);
      const type = isPlayoffSeasonType(weekType) ? "PO" : weekType;
      if (type !== "RS" && type !== "PO") throw Error("Unknown week phase");
      if (observation) phases[type].push(observation);
    }
  }
  return {
    counts: { week: phases.RS.length, "week-po": phases.PO.length },
    refs: { week: fitPositions(phases.RS), "week-po": fitPositions(phases.PO) },
  };
}

function dayPools() {
  const db = new Database(resolveArchiveDbPath(), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const rows = db
      .prepare(
        `SELECT a.season_year AS year, d.effective_json AS line
         FROM effective_player_day_stat_lines d
         JOIN season_archives a ON a.season_id = d.season_id
         WHERE a.season_year IN (${DAY_SEASONS.map(() => "?").join()})`,
      )
      .iterate(...DAY_SEASONS.map(String)) as Iterable<{
      year: string;
      line: string;
    }>;
    const history: HistoricalDay[] = [];
    for (const { year, line } of rows) {
      const day = playedDay(JSON.parse(line) as DatabaseRecord);
      if (day) history.push({ ...day, year: Number(year) });
    }
    return createDayMarket(2027).fit(history, DAY_SEASONS)(goalieWinWeight)
      .pools;
  } finally {
    db.close();
  }
}

const { values } = parseArgs({
  options: {
    help: { type: "boolean" },
    snapshots: { type: "string" },
    write: { type: "boolean" },
  },
});
if (values.help) console.log(HELP);
else {
  if (!values.snapshots) throw Error("--snapshots is required");
  const periodFile = path.join(runtime, "player-period-reference.json");
  const { counts, refs } = weekCurves(values.snapshots);
  const pools = dayPools();
  console.log(
    JSON.stringify(
      {
        counts,
        refs,
        days: Object.entries(pools).map(([p, v]) => [p, v.length]),
      },
      null,
      2,
    ),
  );
  if (values.write) {
    const stored = json<{ counts: object; refs: object }>(periodFile);
    Object.assign(stored.counts, counts);
    Object.assign(stored.refs, refs);
    writeFileSync(periodFile, JSON.stringify(stored, null, 2) + "\n");
    writeFileSync(
      path.join(runtime, "player-day-reference-2027.json"),
      JSON.stringify(pools) + "\n",
    );
  }
}
