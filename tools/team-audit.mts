import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseRecord as Row } from "../scripts/src/integrations/data/records";
import { buildSeasonStatLines } from "../scripts/src/domains/aggregation/season-stat-aggregation";
import {
  impactRowKey,
  impactId,
  scoreSeasonImpact,
} from "../scripts/src/domains/ranking/uniform-impact";
import {
  frozenExposure,
  rateTeamPeriods,
} from "../scripts/src/domains/ranking/team-publication";
import {
  teamSeasonAggregate,
  teamSeasonGrade,
} from "../scripts/src/domains/ranking/team-period-grades";
import ref from "../scripts/src/domains/ranking/team-grade-reference.json";
import opening from "../scripts/src/domains/ranking/team-opening-reference.json";
import { gshlPerformanceRating } from "../src/lib/utils/domain/gshl-performance-rating";
import { midrank } from "./player-audit-percentile.mts";
import { seasonCategoryKey } from "../src/lib/utils/domain/season-category";
import { teamRatingFormat } from "../src/lib/utils/domain/rating-versions";
// Read-only replay. The optional second file is the independently reviewed
// no-appearance list. Never infer appearances from an incomplete stat line.
const dir = process.argv[2];
if (!dir) throw Error("Expected a local historical snapshot directory");
const read = (file: string) =>
  JSON.parse(readFileSync(join(dir, file + ".json"), "utf8"));
const exclusions = new Map<string, string>();
if (process.argv[3]) {
  const reviewed = JSON.parse(readFileSync(process.argv[3], "utf8"));
  if (reviewed.version !== "gshl-missing-gp-source-classification-v1")
    throw Error("Unknown source review");
  for (const line of reviewed.rows)
    if (
      [
        "no-official-regular-appearance-zero-placeholder",
        "no-official-regular-appearance-stale-populated-fields",
      ].includes(line.classification)
    )
      exclusions.set(line.statLineId, line.date);
}
let omitted = 0;
const {
  seasons,
  weeks,
  teams: clubs,
}: { teams: Row[]; seasons: Row[]; weeks: Row[] } = read("inventory");
const rows = (table: string, id: string): Row[] =>
  read(table + "StatLines-" + id);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const mean = (a: number[]) => sum(a) / a.length;
const ranks = (a: number[]) => {
  const sorted = [...a].sort((x, y) => x - y);
  return a.map((x) => midrank(sorted, x));
};
const centered = (a: number[]) => {
  const m = mean(a);
  return a.map((x) => x - m);
};
function rho(a: number[], b: number[]) {
  const x = centered(ranks(a)),
    y = centered(ranks(b));
  return (
    sum(x.map((t, i) => t * y[i]!)) /
    Math.sqrt(sum(x.map((t) => t * t)) * sum(y.map((t) => t * t)))
  );
}
const quant = (a: number[], p: number) =>
  [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]!;
const describe = (a: number[]) => ({
  n: a.length,
  median: quant(a, 0.5),
  p10: quant(a, 0.1),
  p90: quant(a, 0.9),
  over100: a.filter((v) => v > 100).length,
  max: Math.max(...a),
});
const goal = new Set(["W", "GAA", "SVP", "SV", "SO"]);
const num = (r: Row, k: string) => Number(r[k] ?? 0);
const weights = [0, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1];
type Comparison = {
  weight: number;
  win: number;
  share: number;
  points: number;
  moved: number;
  maxMove: number;
};
const results: {
  year: number;
  days: ReturnType<typeof describe>;
  weeks: number;
  weekly: number;
  teams: number;
  blends: Comparison[];
}[] = [];
const allDays: number[] = [],
  allWeeks: number[] = [],
  light: number[] = [],
  heavy: number[] = [],
  noGoalie: number[] = [],
  goalies: number[] = [];
let excluded = 0,
  unqualified = 0,
  missingSO = 0;
for (const season of [...seasons].sort(
  (a, b) => Number(b.year) - Number(a.year),
)) {
  const year = Number(season.year);
  if (year < 2015 || year > 2026) continue;
  const id = impactId(season),
    cats = (season.categories as string[]).map(seasonCategoryKey);
  const calendar = weeks.filter(
    (w) => w.seasonId === id && w.weekType === "RS",
  );
  const exposure = new Map(
    calendar.map((w) => [impactId(w), frozenExposure(w)!]),
  );
  if ([...exposure.values()].some((x) => !(x > 0)))
    throw Error("Missing frozen schedule " + year);
  const sourceDays = calendar
    .flatMap((w) => rows("playerDay", impactId(w)))
    .filter((r) => {
      const date = exclusions.get(impactId(r));
      if (!date) return true;
      if (date !== r.date || r.GP != null || r.GS != null)
        throw Error("Review no longer matches player day");
      omitted++;
      return false;
    });
  const withId = (row: Row) => ({ ...row, id: impactId(row) });
  const {
    playerDays: days,
    teamDays: td,
    teamWeeks: tw,
    teamSeasons: native,
  } = buildSeasonStatLines(
    id,
    sourceDays,
    withId(season),
    calendar.map(withId),
    clubs.filter((t) => t.seasonId === id).map(withId),
    new Date("2026-10-01T12:00:00Z"),
  );
  const ts = rows("teamSeason", id)
    .filter((r) => r.seasonType === "RS")
    .map((r) => {
      const rebuilt = native.find(
        (t) => t.gshlTeamId === r.gshlTeamId && t.seasonType === "RS",
      );
      if (!rebuilt) throw Error("Missing team season " + year);
      return {
        ...r,
        ...rebuilt,
        teamW: r.teamW,
        teamL: r.teamL,
        teamT: r.teamT,
      } as Row;
    });
  if (tw.length !== calendar.length * ts.length || !ts.length)
    throw Error("Incomplete team weeks " + year);
  const { scores } = await scoreSeasonImpact({
    season,
    weeks: calendar,
    days,
    tables: { teamDayStatLines: td },
    marketYear: year,
  });
  const daily: number[] = [];
  const starts = new Map<string, number>();
  for (const r of days)
    if (r.posGroup === "G" && Number(r.GS) === 1) {
      const k = String(r.gshlTeamId) + "|" + r.weekId;
      starts.set(k, (starts.get(k) ?? 0) + 1);
    }
  for (const d of td) {
    const v = scores
      .get("teamDayStatLines")!
      .get(impactRowKey("teamDayStatLines", d))!;
    const grade = gshlPerformanceRating(v, "teamDayStatLines");
    if (!v.ratingAppearances) {
      if (grade !== null) throw Error("Rated off-day");
      excluded++;
      continue;
    }
    if (grade == null || !Number.isFinite(grade))
      throw Error("Missing played grade");
    daily.push(grade);
    if (v.ratingAppearances <= 3) light.push(grade);
    if (v.ratingAppearances >= 9) heavy.push(grade);
    (Number(d.TOI) > 0 ? goalies : noGoalie).push(grade);
  }
  allDays.push(...daily);
  rateTeamPeriods({
    year,
    cats,
    weeks: calendar,
    days,
    teamDays: td,
    teamWeeks: tw,
    seasons: [],
    fixtures: [],
    splits: [],
    totals: [],
    picks: [],
    standings: [],
    decisions: new Map(),
    projections: [],
    exposure,
  });
  const qualified = (r: Row) =>
    (starts.get(String(r.gshlTeamId) + "|" + r.weekId) ?? 0) >=
    (year === 2015 ? 1 : 2);
  // Replay each pairing separately from the model, on the actual same-week
  // schedule. Cross products compare goalie rates without display rounding.
  const comparison = (a: Row, b: Row, k: string) => {
    if (goal.has(k) && (!qualified(a) || !qualified(b)))
      return Number(qualified(a)) - Number(qualified(b));
    if (k === "GAA")
      return Math.sign(
        num(b, "GA") * num(a, "TOI") - num(a, "GA") * num(b, "TOI"),
      );
    if (k === "SVP")
      return Math.sign(
        num(a, "SV") * num(b, "SA") - num(b, "SV") * num(a, "SA"),
      );
    return Math.sign(num(a, k) - num(b, k));
  };
  const weekly: number[] = [],
    wins = new Map<Row, number>(),
    shares = new Map<Row, number>();
  for (const w of calendar) {
    const field = tw.filter((t) => t.weekId === impactId(w));
    if (new Set(field.map((t) => t.gshlTeamId)).size !== ts.length)
      throw Error("Incomplete field");
    for (const a of field) {
      if (!qualified(a)) unqualified++;
      const margins = field
        .filter((b) => b !== a)
        .map((b) => sum(cats.map((k) => comparison(a, b, k))));
      wins.set(a, mean(margins.map((m) => (1 + Math.sign(m)) / 2)));
      shares.set(a, 0.5 + mean(margins) / (2 * cats.length));
      if (a.performanceRating == null || !Number.isFinite(a.performanceImpact))
        throw Error("Missing team week");
      allWeeks.push(Number(a.performanceRating));
    }
    weekly.push(
      rho(
        field.map((t) => Number(t.performanceRating)),
        field.map((t) => wins.get(t)!),
      ),
    );
  }
  const format = teamRatingFormat(year);
  const teams = ts.map((r) => {
    const group = tw.filter((t) => t.gshlTeamId === r.gshlTeamId);
    const ds = td.filter((t) => t.gshlTeamId === r.gshlTeamId);
    const total = sum(group.map((t) => exposure.get(String(t.weekId))!));
    const fixed = (opening.scheduleTotals as Record<string, number>)[
      String(r.gshlTeamId)
    ];
    const games = fixed && Math.abs(fixed - total) < 1e-10 ? fixed : total;
    const count = (k: string) =>
      sum((k === "W" ? ds : group).map((d) => num(d, k)));
    if (cats.includes("SO"))
      missingSO += sum(ds.map((d) => num(d, "SO"))) - count("SO");
    const values = Object.fromEntries(
      cats.map((k) => [
        k,
        k === "GAA"
          ? -num(r, "GA") / num(r, "TOI")
          : k === "SVP"
            ? num(r, "SV") / num(r, "SA")
            : count(k) / games,
      ]),
    );
    const impacts = group.map((t) => Number(t.performanceImpact));
    const grade = teamSeasonGrade(format, values, impacts, false)!;
    const zWeek =
      (mean(impacts) - ref.regular.weeklyMean) / ref.regular.weeklySD;
    const zAgg =
      (teamSeasonAggregate(format, values, false) - ref.regular.aggregateMean) /
      ref.regular.aggregateSD;
    return {
      grade,
      win: mean(group.map((t) => wins.get(t)!)),
      share: mean(group.map((t) => shares.get(t)!)),
      points:
        (num(r, "teamW") + 0.5 * num(r, "teamT")) /
        (num(r, "teamW") + num(r, "teamL") + num(r, "teamT")),
      blend: (x: number) => x * zWeek + (1 - x) * zAgg,
    };
  });
  const baseline = ranks(teams.map((t) => t.grade));
  // Compare unrounded rankings. All cohorts exceed six weeks, so the common
  // monotone display curve adds no ranking information outside of ties.
  const blends = weights.map((x) => {
    const z = teams.map((t) => t.blend(x)),
      rank = ranks(z);
    return {
      weight: x,
      win: rho(
        z,
        teams.map((t) => t.win),
      ),
      share: rho(
        z,
        teams.map((t) => t.share),
      ),
      points: rho(
        z,
        teams.map((t) => t.points),
      ),
      moved: rank.filter((v, i) => v !== baseline[i]).length,
      maxMove: Math.max(
        ...rank.map((v, i) => Math.abs(v - baseline[i]!) * teams.length),
      ),
    };
  });
  results.push({
    year,
    days: describe(daily),
    weeks: calendar.length,
    weekly: mean(weekly),
    teams: teams.length,
    blends,
  });
  console.error("Completed", year);
}
if (results.length !== 12) throw Error("Expected all 12 completed seasons");
results.reverse();
const baseline = weights.indexOf(0.75);
const summary = weights.map((weight, i) => {
  const series = results.map((r) => r.blends[i]!);
  const delta = series.map((s, j) => s.win - results[j]!.blends[baseline]!.win);
  return {
    weight,
    win: mean(series.map((s) => s.win)),
    share: mean(series.map((s) => s.share)),
    points: mean(series.map((s) => s.points)),
    better: delta.filter((x) => x > 1e-10).length,
    worse: delta.filter((x) => x < -1e-10).length,
    moved: sum(series.map((s) => s.moved)),
    maxMove: Math.max(...series.map((s) => s.maxMove)),
  };
});
console.log(
  JSON.stringify(
    {
      omitted,
      daily: describe(allDays),
      excluded,
      light: describe(light),
      heavy: describe(heavy),
      goalies: describe(goalies),
      noGoalie: describe(noGoalie),
      weekly: describe(allWeeks),
      unqualified,
      missingSO,
      meanWeekly: mean(results.map((r) => r.weekly)),
      summary,
      results,
    },
    (_k, v) => {
      if (typeof v === "number" && !Number.isFinite(v))
        throw Error("Invalid audit metric");
      return v;
    },
    2,
  ),
);
