import { parseArgs } from "node:util";
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { keeperSnapshot } from "../../integrations/data/keeper-snapshot";
import {
  keeperChanges,
  publishKeepers,
} from "../../integrations/data/keeper-publication";
import { keeperVersion, type KeeperSource } from "../../../../src/lib/ratings";
import { PLAYER_OVERALL_VERSION } from "../../../../src/lib/utils/domain/rating-versions";
import { createNightlyNhlClient } from "../../integrations/nhl/nightly-season-refresh";

const { values: v } = parseArgs({
  options: {
    help: { type: "boolean" },
    year: { type: "string" },
    deployment: { type: "string" },
    plan: { type: "string" },
    backup: { type: "string" },
    mode: { type: "string", default: "preview" },
    sha256: { type: "string" },
  },
});
const hash = (b: string) => createHash("sha256").update(b).digest("hex");
const year = Number(v.year);
const deployment = "polished-tern-709";
if (v.help) {
  console.log(
    "Player Overall, Contract Value and base salaries. --deployment polished-tern-709 --year ENDING_YEAR --plan NEW_JSON --mode preview | preflight | apply | verify. Preview reads NHL history and profiles and writes a private local snapshot. Other modes require --sha256 PREVIEW_DIGEST and --backup INDEPENDENT_COPY. Apply runs preflight and verification. No contract edits.",
  );
  process.exit(0);
}
if (
  !Number.isInteger(year) ||
  year < 2022 ||
  v.deployment !== deployment ||
  !v.plan ||
  !["preview", "preflight", "apply", "verify"].includes(v.mode!)
)
  throw Error("Invalid keeper scope");
const live = await keeperSnapshot(year);
if (v.mode === "preview") {
  const changes = keeperChanges(live);
  const bytes = JSON.stringify({
    deployment,
    version: keeperVersion,
    overallVersion: PLAYER_OVERALL_VERSION,
    source: live,
    changes,
  });
  writeFileSync(v.plan, bytes, { flag: "wx", mode: 0o600 });
  console.log({
    year,
    sha256: hash(bytes),
    players: changes.length,
    lines: changes.filter((x) => x.line).length,
    unrated: changes.filter((x) => x.next.overallRating === null).length,
    priceChanges: changes.filter((x) => x.player.salary !== x.next.salary)
      .length,
  });
} else {
  const bytes = readFileSync(v.plan, "utf8");
  if (
    !v.backup ||
    realpathSync(v.backup) === realpathSync(v.plan) ||
    hash(bytes) !== v.sha256 ||
    hash(readFileSync(v.backup, "utf8")) !== v.sha256
  )
    throw Error("Reviewed plan and independent copy required");
  const plan = JSON.parse(bytes),
    source: KeeperSource = plan.source;
  if (
    plan.deployment !== deployment ||
    plan.version !== keeperVersion ||
    plan.overallVersion !== PLAYER_OVERALL_VERSION ||
    source.year !== year ||
    JSON.stringify(keeperChanges(source)) !== JSON.stringify(plan.changes)
  )
    throw Error("Keeper plan or model changed");
  // Re-read the full training and pricing population; only our output fields
  // may differ when resuming. CAS checks their exact before/after states.
  const inputs = (s: KeeperSource) =>
    JSON.stringify(s, (key, x) =>
      [
        "salary",
        "overallRating",
        "overallRk",
        "currentRating",
        "currentRk",
      ].includes(key)
        ? undefined
        : x,
    );
  if (inputs(live) !== inputs(source))
    throw Error("Keeper inputs changed; preview again");
  const check = await publishKeepers(source, false);
  console.log({ preflight: check });
  if (v.mode === "verify" && check.wouldUpdate)
    throw Error("Incomplete keeper publication");
  if (v.mode === "apply") {
    const changed = await publishKeepers(source, true);
    console.log({ applied: changed });
    const verify = await publishKeepers(source, false);
    if (inputs(await keeperSnapshot(year)) !== inputs(source))
      throw Error(
        "Keeper population changed during publication; preview again",
      );
    console.log({ verify });
    if (verify.wouldUpdate) throw Error("Incomplete keeper publication");
    const client = await createNightlyNhlClient();
    await client.publishRankings(source.seasonId);
  }
}
