import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { NIGHTLY_NHL_ATOMIC_LIMIT } from "../../../../src/lib/utils/domain/nightly-nhl-refresh";
import { prepareNightlyIdentities } from "../../integrations/nhl/nightly-identities";
import { fetchNightlyNhlSnapshot } from "../../integrations/nhl/nightly-season-source";
import {
  createNightlyNhlClient,
  prepareNightlyNhlRefresh,
  verifyNightlyNhlRefresh,
  withProvisionedPlayer,
} from "../../integrations/nhl/nightly-season-refresh";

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
  let before = await client.snapshot(values["season-id"]);
  const year = Number(before.season.year),
    season = (year - 1) * 10000 + year;
  if (!Number.isSafeInteger(year) || year < 1918 || year > 2200)
    throw Error("Canonical NHL season year invalid");
  await save("before.json", before);
  stage = "official reports";
  const source = await fetchNightlyNhlSnapshot(values.date, season);
  const text = JSON.stringify(source, null, 2) + "\n",
    sourceSha256 = createHash("sha256").update(text).digest("hex");
  await writeFile(resolve(output, "source.json"), text, { flag: "wx" });
  if (source.status !== "ready") {
    if (values.apply) await client.publishRankings(values["season-id"]);
    await save("result.json", {
      status: "deferred",
      deployment: client.deployment,
      apply: values.apply,
      writes: 0,
      readiness: source.readiness,
      sourceSha256,
    });
    console.log(
      JSON.stringify({
        status: "deferred",
        reason: source.readiness.reason,
        output,
      }),
    );
    if (values.apply) process.exitCode = 2;
    return;
  }
  stage = "identity lookup";
  const identities = await prepareNightlyIdentities(
    before.players,
    source.players,
  );
  await save("identity-source.json", identities);
  const pending: {
    playerId: string;
    action: "existing" | "create" | "link";
    nhlPlayerId: number;
  }[] = [];
  for (const identity of identities) {
    stage = `identity reconciliation for NHL player ${identity.official.nhlPlayerId}`;
    const resolved = await client.provisionIdentity({
      expectedPlayerPopulation: before.players,
      official: identity.official,
      apply: values.apply ?? false,
    });
    if (values.apply) {
      before = {
        ...before,
        players: withProvisionedPlayer(
          before.players,
          resolved,
          identity.official.nhlPlayerId,
        ),
      };
    } else {
      const playerId =
        resolved.playerId ?? `pending:${identity.official.nhlPlayerId}`;
      pending.push({
        playerId,
        action: resolved.action,
        nhlPlayerId: identity.official.nhlPlayerId,
      });
    }
  }
  await save("identity-result.json", {
    apply: values.apply,
    identities: identities.length,
    pending,
  });
  const planningSnapshot = pending.length
    ? {
        ...before,
        players: [
          ...before.players.filter(
            (p) => !pending.some((x) => x.playerId === p._id),
          ),
          ...pending.map((p) => ({
            _id: p.playerId,
            nhlApiId: String(p.nhlPlayerId),
          })),
        ],
      }
    : before;
  stage = "season planning";
  const plan = await prepareNightlyNhlRefresh(
    planningSnapshot,
    source.players,
    source.teams,
  );
  await save("plan.json", {
    seasonId: values["season-id"],
    sourceSha256,
    sourceFetchedAt: source.sourceFetchedAt,
    ...plan,
  });
  if (!values.apply && pending.length) {
    await save("result.json", {
      status: "dry-run",
      deployment: client.deployment,
      players: plan.players.length,
      teams: plan.teams.length,
      identities: pending,
      statPreflightDeferredForIdentities: true,
      writes: 0,
    });
    console.log(
      JSON.stringify({
        status: "dry-run",
        players: plan.players.length,
        teams: plan.teams.length,
        identities: pending,
        statPreflightDeferredForIdentities: true,
        output,
      }),
    );
    return;
  }
  let revision = before.statsRevision;
  if (revision === undefined) throw Error("NHL source revision unavailable");
  let matched = 0,
    changed = 0,
    updated = 0;
  const completeSeason =
    plan.players.length + plan.teams.length <= NIGHTLY_NHL_ATOMIC_LIMIT;
  // The complete season is validated and committed in one transaction. Larger
  // cohorts retain the existing all-batch preflight and per-batch checks.
  const batches = completeSeason
    ? [
        {
          completeSeason: true as const,
          players: plan.players.map(
            ({ expectedRow: _expectedRow, ...row }) => row,
          ),
          teams: plan.teams,
        },
      ]
    : Array.from(
        { length: Math.max(Math.ceil(plan.players.length / 64), 1) },
        (_, i) => ({
          players: plan.players.slice(i * 64, (i + 1) * 64),
          teams: i === 0 ? plan.teams : [],
        }),
      );
  const args = (batch: (typeof batches)[number], apply: boolean) => ({
    seasonId: values["season-id"],
    expectedSeason: before.season,
    expectedStatsRevision: revision,
    sourceFetchedAt: Date.parse(source.sourceFetchedAt),
    sourceSha256,
    ...batch,
    apply,
  });
  stage = "batch preflight";
  if (values.apply && !completeSeason) {
    for (const batch of batches) await client.refreshBatch(args(batch, false));
    stage = "batch refresh";
  } else if (values.apply) stage = "season refresh";
  for (const batch of batches) {
    const result = await client.refreshBatch(
      args(batch, values.apply ?? false),
    );
    matched += result.matched;
    changed += result.changed;
    updated += result.updated;
    revision = result.statsRevision;
  }
  stage = "verification";
  const after = values.apply
    ? await client.snapshot(values["season-id"])
    : before;
  await save("after.json", after);
  if (after.statsRevision !== revision)
    throw Error("NHL population changed during verification");
  if (values.apply) {
    verifyNightlyNhlRefresh(
      after,
      plan,
      sourceSha256,
      Date.parse(source.sourceFetchedAt),
    );
    stage = "ranking publication";
    await client.publishRankings(values["season-id"], revision);
  }
  await save("result.json", {
    status: values.apply ? "applied" : "dry-run",
    deployment: client.deployment,
    seasonId: values["season-id"],
    nhlSeason: season,
    sourceFetchedAt: source.sourceFetchedAt,
    sourceSha256,
    matched,
    changed,
    updated,
    players: plan.players.length,
    teams: plan.teams.length,
    hockeyModelRefitted: false,
  });
  console.log(
    JSON.stringify({
      status: values.apply ? "applied" : "dry-run",
      matched,
      changed,
      updated,
      players: plan.players.length,
      teams: plan.teams.length,
      output,
    }),
  );
}
