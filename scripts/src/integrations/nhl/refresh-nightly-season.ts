import { createHash } from "node:crypto";
import { NIGHTLY_NHL_ATOMIC_LIMIT } from "../../../../src/lib/utils/domain/nightly-nhl-refresh";
import { prepareNightlyIdentities } from "./nightly-identities";
import {
  prepareNightlyNhlRefresh,
  verifyNightlyNhlRefresh,
  withProvisionedPlayer,
  type nightlyNhlClient,
} from "./nightly-season-refresh";
import { fetchNightlyNhlSnapshot } from "./nightly-season-source";

/** Refreshes official NHL season totals once the date's games are final. */
export async function refreshNightlySeason(input: {
  client: ReturnType<typeof nightlyNhlClient>;
  seasonId: string;
  date: string;
  apply: boolean;
  /** Keeps evidence for review. */
  save?: (name: string, body: unknown) => Promise<void>;
  onStage?: (stage: string) => void;
}): Promise<"applied" | "dry-run" | "deferred"> {
  const {
    client,
    seasonId,
    date,
    apply,
    save = async () => undefined,
    onStage = () => undefined,
  } = input;
  let before = await client.snapshot(seasonId);
  const year = Number(before.season.year),
    season = (year - 1) * 10000 + year;
  if (!Number.isSafeInteger(year) || year < 1918 || year > 2200)
    throw Error("Canonical NHL season year invalid");
  await save("before.json", before);
  onStage("official reports");
  const source = await fetchNightlyNhlSnapshot(date, season);
  const text = JSON.stringify(source, null, 2) + "\n",
    sourceSha256 = createHash("sha256").update(text).digest("hex");
  await save("source.json", source);
  if (source.status !== "ready") {
    if (apply) await client.publishRankings(seasonId);
    await save("result.json", {
      status: "deferred",
      apply,
      writes: 0,
      readiness: source.readiness,
      sourceSha256,
    });
    console.log(
      JSON.stringify({
        status: "deferred",
        reason: source.readiness.reason,
      }),
    );
    return "deferred";
  }
  onStage("identity lookup");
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
    onStage(
      `identity reconciliation for NHL player ${identity.official.nhlPlayerId}`,
    );
    const resolved = await client.provisionIdentity({
      expectedPlayerPopulation: before.players,
      official: identity.official,
      apply,
    });
    if (apply) {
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
    apply,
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
  onStage("season planning");
  const plan = await prepareNightlyNhlRefresh(
    planningSnapshot,
    source.players,
    source.teams,
  );
  await save("plan.json", {
    seasonId,
    sourceSha256,
    sourceFetchedAt: source.sourceFetchedAt,
    ...plan,
  });
  if (!apply && pending.length) {
    await save("result.json", {
      status: "dry-run",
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
      }),
    );
    return "dry-run";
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
    seasonId,
    expectedSeason: before.season,
    expectedStatsRevision: revision,
    sourceFetchedAt: Date.parse(source.sourceFetchedAt),
    sourceSha256,
    ...batch,
    apply,
  });
  onStage("batch preflight");
  if (apply && !completeSeason) {
    for (const batch of batches) await client.refreshBatch(args(batch, false));
    onStage("batch refresh");
  } else if (apply) onStage("season refresh");
  for (const batch of batches) {
    const result = await client.refreshBatch(args(batch, apply));
    matched += result.matched;
    changed += result.changed;
    updated += result.updated;
    revision = result.statsRevision;
  }
  onStage("verification");
  const after = apply ? await client.snapshot(seasonId) : before;
  await save("after.json", after);
  if (after.statsRevision !== revision)
    throw Error("NHL population changed during verification");
  if (apply) {
    verifyNightlyNhlRefresh(
      after,
      plan,
      sourceSha256,
      Date.parse(source.sourceFetchedAt),
    );
    onStage("ranking publication");
    await client.publishRankings(seasonId, revision);
  }
  await save("result.json", {
    status: apply ? "applied" : "dry-run",
    seasonId,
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
      status: apply ? "applied" : "dry-run",
      matched,
      changed,
      updated,
      players: plan.players.length,
      teams: plan.teams.length,
    }),
  );
  return apply ? "applied" : "dry-run";
}
