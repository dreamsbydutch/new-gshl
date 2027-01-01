import { midrank } from "./player-audit-percentile.mts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  scoreSeasonImpact,
  impactRowKey,
} from "../scripts/src/domains/ranking/uniform-impact";
import { nhlSeasonRating } from "../scripts/src/runtime/fantasy-market";
import { gshlPerformanceRating } from "../src/lib/utils/domain/gshl-performance-rating";
const [dir, nhl, mode] = process.argv.slice(2);
if (!dir || !nhl || (mode && mode !== "fixed"))
  throw Error(
    "Expected GSHL snapshot directory and NHL snapshot file, optionally followed by fixed",
  );
const marketYear = (year: number) => (mode === "fixed" ? 2026 : year);
function read(file: string) {
  return JSON.parse(readFileSync(file, "utf8"));
}
type Row = import("../scripts/src/integrations/data/records").DatabaseRecord;
const inventory: { seasons: Row[]; weeks: Row[] } = read(
  join(dir, "inventory.json"),
);
const source = (table: string, id: string): Row[] =>
  read(join(dir, table + "-" + id + ".json"));
const rows: {
  year: number;
  period: string;
  pos: string;
  n: number;
  grade: number;
}[] = [];
for (const season of inventory.seasons) {
  const year = Number(season.year);
  if (year < 2023 || year > 2026) continue;
  const weeks = inventory.weeks.filter(
    (w) => w.seasonId === season._id && w.weekType === "RS",
  );
  const days = weeks
    .flatMap((w) => source("playerDayStatLines", String(w._id)))
    .filter((d) => Number(d.GP) === 1);
  const tables = {
    playerDayStatLines: days,
    playerWeekStatLines: source(
      "playerWeekStatLines",
      String(season._id),
    ).filter((r) => weeks.some((w) => w._id === r.weekId)),
    playerSplitStatLines: source(
      "playerSplitStatLines",
      String(season._id),
    ).filter((r) => r.seasonType === "RS"),
    playerTotalStatLines: source(
      "playerTotalStatLines",
      String(season._id),
    ).filter((r) => r.seasonType === "RS"),
  };
  const { scores } = await scoreSeasonImpact({
    season,
    weeks,
    days,
    tables,
    marketYear: marketYear(year),
  });
  for (const period of Object.keys(tables) as (keyof typeof tables)[]) {
    for (const r of tables[period]) {
      const f = scores.get(period)!.get(impactRowKey(period, r))!;
      const grade = gshlPerformanceRating({ ...r, ...f }, period, year);
      if (grade !== null)
        rows.push({
          year,
          period,
          pos: String(r.posGroup),
          n: f.ratingAppearances,
          grade,
        });
    }
  }
  console.error(year, rows.length);
}
let missing = 0;
for (const { season, stats } of read(nhl).seasons as {
  season: Row;
  stats: Row[];
}[]) {
  const year = Number(season.year);
  if (year < 2023 || year > 2026) continue;
  for (const r of stats)
    if (Number(r.GP) > 0) {
      if (r.posGroup !== "G" && (r.PPP == null || r.PPP === "")) {
        missing++;
        continue;
      }
      rows.push({
        year,
        period: "NHL",
        pos: String(r.posGroup),
        n: Number(r.GP),
        grade: nhlSeasonRating(r, marketYear(year)),
      });
    }
}

console.log({ missing });
console.log(
  "Position N p10 median p90 p99 top1 shortN shortMax holdoutN currentTop1 relativeTop1 relativeShortTop1",
);
for (const period of new Set(rows.map((r) => r.period))) {
  const pool = rows.filter((r) => r.period === period);
  const sorted = pool.map((r) => r.grade).sort((a, b) => a - b);
  const cutoff = sorted[Math.floor(0.99 * sorted.length)]!;
  const test = pool.filter((r) => r.year === 2026);
  const threshold = test.map((r) => r.grade).sort((a, b) => a - b)[
    Math.floor(0.99 * test.length)
  ]!;
  const short =
    period === "playerDayStatLines"
      ? 0
      : period === "playerWeekStatLines"
        ? 1
        : 5;
  console.log(period, cutoff, threshold);
  for (const pos of ["F", "D", "G"]) {
    const group = pool.filter((r) => r.pos === pos);
    const grades = group.map((r) => r.grade).sort((a, b) => a - b);
    const baseline = group
      .filter((r) => r.year < 2026)
      .map((r) => r.grade)
      .sort((a, b) => a - b);
    const holdout = group.filter((r) => r.year === 2026);
    const small = group.filter((r) => r.n <= short);
    const elite = holdout.filter((r) => midrank(baseline, r.grade) >= 0.99);
    console.log(
      pos,
      group.length,
      ...[0.1, 0.5, 0.9, 0.99].map(
        (q) => grades[Math.floor(grades.length * q)],
      ),
      group.filter((r) => r.grade >= cutoff).length,
      small.length,
      small.length ? Math.max(...small.map((r) => r.grade)) : "-",
      holdout.length,
      holdout.filter((r) => r.grade >= threshold).length,
      elite.length,
      elite.filter((r) => r.n <= short).length,
    );
  }
}
