import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { capturedCli } from "../../integrations/data/production-operator-cli";

const deployment = "polished-tern-709";
type Entry = {
  id: string;
  expected: Record<string, unknown>;
  next: Record<string, unknown>;
};
const tables = [
  "teamDayStatLines",
  "teamWeekStatLines",
  "teamSeasonStatLines",
  "matchups",
];
const { values } = parseArgs({
  options: {
    help: { type: "boolean" },
    plan: { type: "string" },
    apply: { type: "boolean" },
    sha256: { type: "string" },
    year: { type: "string" },
  },
});
if (values.help) {
  console.log(
    "publish-team-ratings --plan <reviewed JSON> [--year <ending year>] [--apply --sha256 <dry-run hash>]. Production polished-tern-709. Checks complete row preimages and updates team ratings only. No inserts or deletes.",
  );
  process.exit(0);
}
if (!values.plan) throw Error("Supply --plan");
const bytes = await readFile(values.plan),
  digest = createHash("sha256").update(bytes).digest("hex");
if (values.apply && values.sha256 !== digest)
  throw Error("Reviewed dry-run hash required");
const plan = JSON.parse(bytes.toString()) as {
  deployment: string;
  seasons: {
    year: number;
    seasonId: string;
    tables: Record<string, Entry[]>;
  }[];
};
if (plan.deployment !== deployment) throw Error("Wrong deployment");
const seen = new Set<string>();
const batches: { table: string; rows: Entry[]; year: number }[] = [];
for (const { year, seasonId, tables: groups } of plan.seasons) {
  if (values.year && year !== Number(values.year)) continue;
  if (!Number.isInteger(year) || !seasonId) throw Error("Invalid season scope");
  for (const [table, entries] of Object.entries(groups)) {
    if (!tables.includes(table)) throw Error("Invalid table");
    for (const r of entries) {
      if (
        !r.id ||
        r.expected._id !== r.id ||
        r.expected.seasonId !== seasonId ||
        seen.has(r.id)
      )
        throw Error("Invalid or duplicate identity");
      seen.add(r.id);
    }
    for (let i = 0; i < entries.length; i += 75)
      batches.push({ table, rows: entries.slice(i, i + 75), year });
  }
}
if (!seen.size) throw Error("Empty selection");
console.log(deployment, digest, seen.size, "rows");
const serverSecret = (
  await capturedCli([
    "env",
    "get",
    "CONVEX_SERVER_SECRET",
    "--deployment",
    deployment,
  ])
).trim();
if (!serverSecret || /[\r\n]/.test(serverSecret))
  throw Error("Missing credential");
const client = new ConvexHttpClient("https://" + deployment + ".convex.cloud", {
  logger: false,
});
const ref = makeFunctionReference<"mutation">(
  "gshlImpactRatings:publishTeamBatch",
);
async function run(apply: boolean) {
  let cursor = 0,
    failed = false;
  const counts = new Map<string, number>();
  async function worker() {
    while (!failed && cursor < batches.length) {
      const { table, rows, year } = batches[cursor++]!;
      try {
        const result = (await client.mutation(ref, {
          serverSecret,
          apply,
          table,
          rows,
        })) as { changed: number; already: number };
        if (result.changed + result.already !== rows.length)
          throw Error("Batch mismatch");
        counts.set(table, (counts.get(table) ?? 0) + result.changed);
      } catch {
        failed = true;
        throw Error(
          "Batch failed in " +
            year +
            " " +
            table +
            " at " +
            rows[0]!.id +
            "; check source drift and deployment",
        );
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 4 }, worker));
  const fail = results.find((r) => r.status === "rejected");
  if (fail) throw fail.reason;
  console.log(apply ? "Applied" : "Dry run", Object.fromEntries(counts));
  return [...counts.values()].reduce((a, b) => a + b, 0);
}
if ((await run(false)) && values.apply) {
  await run(true);
  if (await run(false)) throw Error("Incomplete publication");
}
