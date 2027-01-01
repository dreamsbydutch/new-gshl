/** Offline season-blocked comparison. No Convex reads or writes. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseRecord as Row } from "../scripts/src/integrations/data/records";
import { buildSeasonStatLines } from "../scripts/src/domains/aggregation/season-stat-aggregation";
import { impactId } from "../scripts/src/domains/ranking/uniform-impact";
import {
  openingSignals,
  frozenExposure,
  rateTeamPeriods,
} from "../scripts/src/domains/ranking/team-publication";
import { projectTeamPower } from "../scripts/src/domains/ranking/team-rating-study";
import { matchupPerformance } from "../scripts/src/domains/power/team-power";
import {
  matchupImportance,
  matchupMerit,
} from "../src/lib/utils/domain/matchup-rating";
import { seasonCategoryKey } from "../src/lib/utils/domain/season-category";

const [, , directory, fixtures, review] = process.argv;
if (!directory || !fixtures || !review)
  throw Error(
    "Supply local inventory directory, matchup directory and reviewed no-appearance JSON",
  );
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const reviewed = read(review);
if (reviewed.version !== "gshl-missing-gp-source-classification-v1")
  throw Error("Unknown review");
const skip = new Map<string, string>();
for (const row of reviewed.rows) {
  if (
    [
      "no-official-regular-appearance-zero-placeholder",
      "no-official-regular-appearance-stale-populated-fields",
    ].includes(row.classification)
  )
    skip.set(row.statLineId, row.date);
}
const { seasons, weeks, teams }: Record<"seasons" | "weeks" | "teams", Row[]> =
  read(join(directory, "inventory.json"));
const withId = (r: Row) => ({ ...r, id: impactId(r) });
const results: { year: number; errors: number[] }[] = [];
let omitted = 0;
for (const season of seasons) {
  const year = Number(season.year);
  if (year < 2015 || year > 2026) continue;
  const id = impactId(season);
  const games: Row[] = read(join(fixtures, "matchups-" + id + ".json"));
  const calendar = weeks
    .filter((w) => w.seasonId === id && w.weekType === "RS")
    .sort((a, b) => Number(a.weekNum) - Number(b.weekNum));
  const clubs = teams.filter((t) => t.seasonId === id).map(withId);
  const cats = (season.categories as string[]).map(seasonCategoryKey);
  const rows: Row[] = calendar.flatMap((w) =>
    read(join(directory, "playerDayStatLines-" + impactId(w) + ".json")),
  );
  const {
    playerDays: days,
    teamDays,
    teamWeeks,
  } = buildSeasonStatLines(
    id,
    rows.filter((row) => {
      const date = skip.get(impactId(row));
      if (!date) return true;
      if (date !== row.date || row.GP != null || row.GS != null)
        throw Error("Review mismatch");
      return false;
    }),
    withId(season),
    calendar.map(withId),
    clubs,
    new Date("2026-10-01T12:00:00Z"),
  );
  const exposure = new Map(
    calendar.map((w) => [impactId(w), frozenExposure(w)!]),
  );
  if ([...exposure.values()].some((n) => !(n > 0)))
    throw Error("Missing week exposure");
  rateTeamPeriods({
    year,
    cats,
    weeks: calendar,
    days,
    teamDays,
    teamWeeks,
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
  const inputs = clubs.map((t) => ({
    id: t.id,
    ...openingSignals(t.id, []),
    impact: [] as (number | null)[],
    expectedCategoryPoints: null,
  }));
  for (const week of calendar) {
    const power = new Map(
      projectTeamPower(inputs).map((t) => [t.id, t.percentile]),
    );
    const grades = new Map(
      teamWeeks
        .filter((t) => t.weekId === impactId(week))
        .map((t) => [String(t.gshlTeamId), t]),
    );
    const played = new Set<string>();
    for (const game of games.filter(
      (g) => g.weekId === impactId(week) && g.isComplete,
    )) {
      const h = String(game.homeTeamId),
        a = String(game.awayTeamId);
      played.add(h);
      played.add(a);
      if (!grades.has(h) || !grades.has(a)) {
        omitted++;
        continue;
      }
      const actual = matchupPerformance(
        game,
        cats,
        grades.get(h),
        grades.get(a),
      );
      if (actual === null) {
        omitted++;
        continue;
      }
      const home = power.get(h)!,
        away = power.get(a)!,
        importance = matchupImportance(game.gameType);
      const mean = (home + away) / 2,
        close = Math.max(0, 100 - Math.abs(home - away));
      const predictions = [
        matchupMerit(home, away, importance).pre,
        0.55 * mean + 0.3 * close + 0.15 * importance,
        0.65 * mean + 0.2 * close + 0.15 * importance,
      ];
      results.push({
        year,
        errors: predictions.map((v) => Math.abs(v - actual)),
      });
    }
    for (const t of inputs) {
      const impact = grades.get(t.id)?.performanceImpact;
      t.impact.push(played.has(t.id) && impact != null ? Number(impact) : null);
    }
  }
}
for (const later of [false, true]) {
  const block = results.filter((r) => r.year >= 2024 === later);
  if (!block.length) throw Error("Missing historical block");
  console.log({
    through: later ? 2026 : 2023,
    games: block.length,
    mae: [0, 1, 2].map(
      (i) => block.reduce((a, b) => a + b.errors[i]!, 0) / block.length,
    ),
  });
}
console.log({ omitted });
