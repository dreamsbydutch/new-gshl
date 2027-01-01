import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createNightlyNhlClient } from "../../integrations/nhl/nightly-season-refresh";
import { refreshNightlySeason } from "../../integrations/nhl/refresh-nightly-season";

const { values } = parseArgs({
  options: {
    target: { type: "string" },
    "season-id": { type: "string" },
    date: { type: "string" },
    output: { type: "string" },
    apply: { type: "boolean", default: false },
    help: { type: "boolean" },
  },
});
let stage = "snapshot";
if (values.help) {
  console.log(
    "Nightly official NHL regular-season player/team statistics and pooled GSHL category season ratings. --target production --season-id <canonical season ID> --date YYYY-MM-DD [--output <new audit directory>] [--apply]. Default is read-only. Requires all requested-date NHL games final and reconciled official reports; deferred apply exits nonzero. Fresh native changes explicitly withhold stale holistic hockey scores; this command does not refit or publish hockey models. Canonical IDs only, no player deletion, names matching, salary changes, deployment or GSHL rollups.",
  );
} else {
  try {
    await main();
  } catch {
    console.error(
      `Nightly NHL refresh failed during ${stage}; inspect retained local source/plan evidence. Private operator diagnostics suppressed.`,
    );
    process.exitCode = 1;
  }
}
async function main() {
  if (values.target !== "production" || !values["season-id"] || !values.date)
    throw Error("Explicit production target, season-id and date required");
  const output = resolve(
    values.output ?? `.local-data/nhl-nightly/${Date.now()}-${process.pid}`,
  );
  await mkdir(resolve(output, ".."), { recursive: true });
  await mkdir(output, { recursive: false });
  const save = async (name: string, body: unknown) =>
    writeFile(resolve(output, name), JSON.stringify(body, null, 2) + "\n", {
      flag: "wx",
    });
  const client = await createNightlyNhlClient();
  const status = await refreshNightlySeason({
    client,
    seasonId: values["season-id"],
    date: values.date,
    apply: values.apply ?? false,
    save,
    onStage: (next) => (stage = next),
  });
  console.log(JSON.stringify({ status, output }));
  if (status === "deferred" && values.apply) process.exitCode = 2;
}
