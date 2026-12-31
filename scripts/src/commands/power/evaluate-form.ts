import { transitionStudy } from "../../domains/power/transition-study";
import {
  prepare,
  study,
  type Opening,
  type EarlyWeek,
} from "../../domains/power/adaptive-study";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  evaluateFormModels,
  replay,
  type History,
} from "../../domains/power/evaluate-form-models";

const { values } = parseArgs({
  options: {
    transitions: { type: "boolean" },
    grid: { type: "boolean" },
    adaptive: { type: "boolean" },
    help: { type: "boolean" },
    directory: { type: "string" },
  },
});
if (values.transitions && values.adaptive) throw Error("Choose one study");
if (values.help)
  console.log(
    "Offline power backtest. --transitions tests transition timing, decay and postseason confidence. --adaptive compares early policies using study-lineup-YYYY.json alongside each season. Add --grid for all validation scores. --directory contains after-published-YYYY.json for 2015 through 2026. No network or database writes.",
  );
else {
  const directory = resolve(values.directory ?? "../.local-data/team-check");
  const weeks = [];
  const early: EarlyWeek[] = [];
  let prior: Parameters<typeof prepare>[3] = new Map();
  for (let year = 2015; year <= 2026; year++) {
    const data = JSON.parse(
      await readFile(
        resolve(directory, "after-published-" + year + ".json"),
        "utf8",
      ),
    ) as History;
    const season = replay(year, data, [], values.transitions);
    weeks.push(...season);
    if (values.adaptive) {
      const opening = JSON.parse(
        await readFile(
          resolve(directory, "study-lineup-" + year + ".json"),
          "utf8",
        ),
      ) as Opening[];
      const { output, next } = prepare(season, data, opening, prior);
      early.push(...output);
      prior = next;
    }
  }
  console.log(
    JSON.stringify(
      values.transitions
        ? transitionStudy(weeks)
        : values.adaptive
          ? study(early, weeks, values.grid)
          : evaluateFormModels(weeks),
      null,
      2,
    ),
  );
}
