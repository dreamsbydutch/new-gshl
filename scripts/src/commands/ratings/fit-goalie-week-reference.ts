import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createPeriodGrader } from "../../domains/ranking/period-grades";
import {
  impactId,
  impactRowKey,
  scoreSeasonImpact,
} from "../../domains/ranking/uniform-impact";
import {
  fitPositions,
  gradePosition,
  type Observation,
} from "../../runtime/player-period-grade";
import { isPlayoffSeasonType } from "../../../../src/lib/utils/domain/rating-versions";
import type { DatabaseRecord as Row } from "../../integrations/data/records";
import old from "../../runtime/player-period-reference.json";

const { values } = parseArgs({
  options: { source: { type: "string" }, write: { type: "boolean" } },
});
if (!values.source)
  throw Error("--source requires the local uniform-impact snapshot directory");
const read = <T>(name: string): T =>
  JSON.parse(readFileSync(join(values.source!, name), "utf8")) as T;
const inventory = read<{ seasons: Row[]; weeks: Row[] }>("inventory.json");
const training: Record<"RS" | "PO", Observation[]> = { RS: [], PO: [] };
const holdout: {
  phase: "RS" | "PO";
  previous: Observation;
  next: Observation;
  reliefOnly: boolean;
}[] = [];
for (const year of [2021, 2022, 2023, 2024, 2025, 2026]) {
  const season = inventory.seasons.find((row) => Number(row.year) === year);
  if (!season) throw Error(`Missing season ${year}`);
  const id = impactId(season);
  const weeks = inventory.weeks.filter((row) => row.seasonId === id);
  const phases = new Map(
    weeks.map((row) => [
      impactId(row),
      isPlayoffSeasonType(row.weekType) ? ("PO" as const) : ("RS" as const),
    ]),
  );
  const playerWeekStatLines = read<Row[]>(`playerWeekStatLines-${id}.json`);
  const days = weeks
    .flatMap((row) => read<Row[]>(`playerDayStatLines-${impactId(row)}.json`))
    .filter((row) => Number(row.GP) === 1);
  const result = await scoreSeasonImpact({
    season,
    weeks,
    days,
    tables: { playerWeekStatLines },
    marketYear: year,
  });
  const grader = createPeriodGrader([season], weeks);
  for (const row of playerWeekStatLines) {
    const key = impactRowKey("playerWeekStatLines", row);
    const phase = phases.get(String(row.weekId));
    if (!phase) throw Error("Missing week phase");
    const line = {
      ...row,
      ...result.scores.get("playerWeekStatLines")!.get(key),
    };
    const minutes = result.goalieWeekMinutes.get(key);
    const next = grader.observe(line, "week", minutes);
    if (!next) continue;
    if (year < 2026) training[phase].push(next);
    else if (next.position === "G")
      holdout.push({
        phase,
        previous: grader.observe(line, "week")!,
        next,
        reliefOnly: minutes!.every((value) => value < 55),
      });
  }
}
const refs = {
  RS: fitPositions(training.RS).G,
  PO: fitPositions(training.PO).G,
};
const changes = holdout.map(({ phase, previous, next, reliefOnly }) => {
  const ref = old.refs[phase === "RS" ? "week" : "week-po"];
  return {
    reliefOnly,
    delta:
      gradePosition(next, { ...ref, G: refs[phase] }) -
      gradePosition(previous, ref),
  };
});
const summary = (rows: typeof changes) => ({
  count: rows.length,
  meanChange: rows.reduce((sum, row) => sum + row.delta, 0) / rows.length,
  movedOnePoint: rows.filter(({ delta }) => Math.abs(delta) >= 1).length,
});
console.log(
  JSON.stringify(
    {
      refs,
      training: Object.fromEntries(
        Object.entries(training).map(([key, rows]) => [key, rows.length]),
      ),
      holdout: summary(changes),
      reliefOnly: summary(changes.filter((row) => row.reliefOnly)),
    },
    null,
    2,
  ),
);
if (values.write)
  writeFileSync(
    new URL("../../runtime/goalie-week-reference.json", import.meta.url),
    JSON.stringify(refs, null, 2) + "\n",
  );
