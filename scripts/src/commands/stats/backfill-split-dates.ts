import { parseArgs } from "node:util";
import { fetchSeasonModel, updateRowsById } from "@gshl-lib/data/convex-store";
import type { DatabaseRecord } from "@gshl-lib/data/records";
import { readVerifiedArchive } from "../../domains/maintenance/player-day-archive";
import { planSplitRosterDates } from "../../domains/maintenance/split-roster-dates";

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: "string" },
      "season-id": { type: "string" },
      apply: { type: "boolean", default: false },
      help: { type: "boolean" },
    },
  });
  const { target, apply } = values;
  const seasonId = values["season-id"];
  const usage =
    "stats:backfill-split-dates --target development|production --season-id <Convex ID> [--apply]";
  if (values.help) return console.log(usage);
  if (!seasonId || (target !== "production" && target !== "development"))
    throw Error(usage);
  const { rows } = await readVerifiedArchive(target, seasonId);
  const [weeks, splits] = await Promise.all([
    fetchSeasonModel<DatabaseRecord>("Week", seasonId),
    fetchSeasonModel<DatabaseRecord>("PlayerSplitStatLine", seasonId),
  ]);
  // Use the checksummed documents, not the SQLite lookup columns.
  function* days() {
    for (const row of rows)
      yield JSON.parse(row.canonicalJson) as DatabaseRecord;
  }
  const { updates, ...counts } = planSplitRosterDates(
    seasonId,
    days(),
    weeks,
    splits,
  );
  console.log(
    JSON.stringify({
      target,
      seasonId,
      apply,
      ...counts,
      pending: updates.length,
      sample: updates.slice(0, 3),
    }),
  );
  if (!apply) return;
  if (counts.conflicts || counts.unmatched || counts.missingSplits)
    throw Error("Resolve archive and split differences before applying");
  const updated = await updateRowsById(
    "PlayerSplitStatLine",
    updates.map(({ id, lastRosterDate }) => ({ id, data: { lastRosterDate } })),
  );
  console.log(JSON.stringify({ updated }));
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Split date backfill failed",
  );
  process.exitCode = 1;
});
