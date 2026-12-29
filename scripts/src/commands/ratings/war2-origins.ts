import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  fitAverageNhlTalent,
  predictAverageNhlTalent,
} from "../../../../src/lib/utils/domain/nhl-average-talent";
import { NHL_REPLACEMENT_RANKS } from "../../../../src/lib/utils/domain/nhl-rank-replacement";
import type { NhlTalentForecastDataset } from "../../../../src/lib/types/nhl-contract-talent-forecast";
const [input, out] = process.argv.slice(2);
if (!input || !out || input === "--help") {
  console.log(
    "Offline WAR research: war2-origins.ts VERIFIED_DATASET EMPTY_OUTPUT_DIRECTORY. No network.",
  );
  process.exit(input === "--help" ? 0 : 1);
}
const hash = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
const bytes = readFileSync(input);
if (
  hash(bytes) !==
  "4de1582781f98f235ada75ca1a30cb2250df4300233bed0df8cd3fa01dba3f4d"
)
  throw Error("Unexpected history");
const { seasons } = JSON.parse(bytes.toString()) as NhlTalentForecastDataset;
for (let year = 2017; year <= 2027; year++) {
  const train = { seasons: seasons.filter((s) => s.year < year) };
  const { artifact } = fitAverageNhlTalent(
    train,
    year - 1,
    hash(JSON.stringify(train)),
  );
  const rows = artifact.profiles
    .filter((p) => p.latestAppearanceYear === year - 1)
    .map((p) => ({
      id: p.nhlPlayerId,
      pos: p.position,
      rate: predictAverageNhlTalent(artifact, p.nhlPlayerId, year)
        .rateAboveAveragePer60,
    }))
    .filter((r) => r.rate !== null);
  const refs = Object.fromEntries(
    (["F", "D", "G"] as const).map((p) => {
      const sorted = rows
        .filter((r) => r.pos === p)
        .sort((a, b) => b.rate! - a.rate!);
      return [p, sorted[NHL_REPLACEMENT_RANKS[p] - 1]!.rate];
    }),
  );
  writeFileSync(
    join(out, "origin-" + year + ".json"),
    JSON.stringify({ year, refs, rows }),
    { flag: "wx" },
  );
  console.log(year, rows.length);
}
