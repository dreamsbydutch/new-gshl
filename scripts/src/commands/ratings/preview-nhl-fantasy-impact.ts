import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  preview,
  type PreviewInput,
} from "../../domains/ranking/nhl-fantasy-impact";
const { values } = parseArgs({
  options: {
    input: { type: "string" },
    output: { type: "string" },
    help: { type: "boolean" },
  },
});
if (values.help) {
  console.log(
    "Offline NHL category impact preview. --input <local JSON> --output <new JSON>. No database or network access. See scripts/README.md for the input contract.",
  );
} else {
  if (!values.input || !values.output)
    throw Error("Supply --input and --output");
  const report = await preview(
    JSON.parse(await readFile(values.input, "utf8")) as PreviewInput,
  );
  await writeFile(values.output, JSON.stringify(report, null, 2) + "\n", {
    flag: "wx",
  });
  for (const fold of report.folds) {
    console.log(fold.year, fold.trainGames, fold.testGames);
    console.table(fold.metrics);
  }
}
