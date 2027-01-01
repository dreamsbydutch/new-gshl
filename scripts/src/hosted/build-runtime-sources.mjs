import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILES = [
  "player-day-impact.js",
  "period-impact.js",
  "../PowerRankingsAlgo.js",
];

/** Line endings differ between checkouts; the embedded copy uses LF. */
export function runtimeSources() {
  return Object.fromEntries(
    FILES.map((file) => [
      file,
      readFileSync(
        new URL(`../runtime/RankingEngine/${file}`, import.meta.url),
        "utf8",
      ).replaceAll("\r\n", "\n"),
    ]),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(
    new URL("./runtime-sources.json", import.meta.url),
    `${JSON.stringify(runtimeSources(), null, 2)}\n`,
  );
