import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { env } from "../../env";
import * as store from "../../integrations/data/convex-store";
import type { DatabaseRecord } from "../../integrations/data/records";
const help = `Recalculate historical draft benchmarks and Calder ratings (production).
Run from scripts/: node --use-system-ca ../node_modules/tsx/dist/cli.mjs src/commands/draft/recalculate-draft-ratings.ts [options]
  --season-id <id>       Restrict to one canonical or legacy season ID.
  --report <path>        JSON report, defaults to ../.local-data/draft-ratings/dry-run.json.
  --apply                Publish Calder, pick snapshots and updated GM draft credit.
  --expect-hash <hash>    Required with --apply; use the reviewed dry-run hash.
  --help                Print help without accessing data.
All started seasons with draft picks and regular-season team rows are included.
Only regular seasons with complete team grades are published.
The report includes every pick's recalculated values and every proposed Calder patch.
No source rows are deleted. Recorded recipients, unrelated award ratings and power are preserved.`;

async function main() {
  const { values } = parseArgs({
    options: {
      "season-id": { type: "string" },
      report: { type: "string" },
      apply: { type: "boolean" },
      "expect-hash": { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  if (values.apply && !values["expect-hash"])
    throw new Error("Apply requires --expect-hash");
  store.configureConvexTarget("production");
  const deployment =
    env.CONVEX_DEPLOYMENT?.trim() || env.CONVEX_DEPLOY_KEY?.split("|", 1)[0];
  const url =
    env.CONVEX_PROD_URL ??
    (deployment?.startsWith("prod:")
      ? `https://${deployment.slice(5)}.convex.cloud`
      : "");
  if (!url) throw new Error("Explicit production target required");
  const target = new URL(url).origin;
  console.log(
    JSON.stringify({
      target,
      mode: values.apply ? "apply" : "dry-run",
      scope: values["season-id"] ?? "all started seasons",
      writes: [
        "teamSeasonStatLines.calderRating",
        "teamSeasonStatLines.calderRk",
        "teamSeasonStatLines.draftMeritSnapshot",
        "teamSeasonStatLines.GMOYRating",
        "teamSeasonStatLines.GMOYRk",
      ],
    }),
  );
  const seasons = await store.fetchModel<DatabaseRecord>("Season");
  const selected = seasons
    .filter(
      (season) =>
        (!values["season-id"] ||
          season.id === values["season-id"] ||
          String(season.legacyId) === values["season-id"]) &&
        Date.parse(String(season.startDate)) <= Date.now(),
    )
    .sort((a, b) => Number(a.year) - Number(b.year));
  if (!selected.length) throw new Error("No started seasons matched");
  const patches = [];
  const pending: { seasonId: string; revision: string }[] = [];
  const reports = [];
  for (const season of selected) {
    const seasonId = String(season.id);
    const review = await store.previewDraftRatings(seasonId);
    if (!review) continue;
    if ("skipped" in review) {
      reports.push({ seasonId, year: season.year, skipped: review.skipped });
      continue;
    }
    const { revision, picks, patches: changes } = review;
    patches.push(...changes);
    if (changes.length) pending.push({ seasonId, revision });
    reports.push({
      seasonId,
      year: season.year,
      revision,
      progress: review.progress,
      picks,
      calderChanges: changes.length,
    });
    console.log(
      JSON.stringify({
        year: season.year,
        picks: picks.length,
        calderChanges: changes.length,
      }),
    );
  }
  const hash = createHash("sha256")
    .update(JSON.stringify({ target, patches, reports }))
    .digest("hex");
  if (values.apply && hash !== values["expect-hash"])
    throw new Error("Live plan differs from reviewed hash; run a new dry run");
  const reportPath = resolve(
    values.report ?? "../.local-data/draft-ratings/dry-run.json",
  );
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(
    reportPath,
    JSON.stringify(
      {
        target,
        hash,
        mode: values.apply ? "apply" : "dry-run",
        patches,
        seasons: reports,
      },
      null,
      2,
    ),
  );
  let updated = 0;
  if (values.apply) {
    for (const { seasonId, revision } of pending)
      updated += await store.publishDraftRatings(seasonId, revision);
    await writeFile(
      `${reportPath}.applied.json`,
      JSON.stringify(
        { target, hash, updated, completedAt: new Date().toISOString() },
        null,
        2,
      ),
    );
  }
  console.log(
    JSON.stringify({
      target,
      seasons: reports.length,
      proposed: patches.length,
      updated,
      hash,
      reportPath,
    }),
  );
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Draft recalculation failed",
  );
  process.exitCode = 1;
});
