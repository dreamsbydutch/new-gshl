import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  auditReferenceMargins,
  draftDiscrepancyRecord,
  type DiscrepancyRecord,
  type MarketReference,
} from "../../domains/ranking/fantasy-market-reference-audit";

const runtime = (name: string) =>
  fileURLToPath(new URL("../../runtime/" + name, import.meta.url));
const { values } = parseArgs({
  options: {
    reference: {
      type: "string",
      default: runtime("fantasy-market-reference.json"),
    },
    record: {
      type: "string",
      default: runtime("fantasy-market-reference-discrepancies.json"),
    },
    draft: { type: "string" },
    help: { type: "boolean" },
  },
});
if (values.help) {
  console.log(
    "Offline reproducibility gate for the frozen fantasy market reference. Replays every stored matchup margin from its stat lines. --reference <JSON> (default: shipped) --record <discrepancy JSON> (default: shipped) [--draft <new JSON>] writes an UNREVIEWED record for a candidate. Exits 1 on any unreviewed or stale difference. No database or network access.",
  );
} else {
  const reference = JSON.parse(
    await readFile(values.reference, "utf8"),
  ) as MarketReference;
  if (values.draft) {
    const draft = draftDiscrepancyRecord(reference);
    await writeFile(values.draft, JSON.stringify(draft, null, 2) + "\n", {
      flag: "wx",
    });
    console.log(
      `Draft lists ${draft.discrepancies.length} differences; review each cause before publication.`,
    );
  } else {
    const record = JSON.parse(
      await readFile(values.record, "utf8"),
    ) as DiscrepancyRecord;
    const result = auditReferenceMargins(reference, record);
    console.log(
      `${result.games} games, ${result.mismatches.length} documented or unreviewed differences, sha256 ${result.sha256}`,
    );
    for (const failure of result.failures) console.error(failure);
    if (result.failures.length) process.exitCode = 1;
    else console.log("Reference margins reproduce.");
  }
}
