import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import {
  planDefenseUpdates,
  type DefenseProfile,
} from "../../domains/maintenance/defense-sides";
import {
  fillShootingHands,
  loadDefenseHistory,
  resolveForwardFallbacks,
  storeRoleHistory,
} from "../../integrations/nhl/forward-fallbacks";
import {
  planForwardUpdates,
  type ForwardProfile,
} from "../../domains/maintenance/forward-updates";

import {
  collectForwardRoles,
  defaultRoleRoot,
} from "../../integrations/nhl/forward-roles";

async function main() {
  const { values } = parseArgs({
    options: {
      season: { type: "string" },
      root: { type: "string" },
      offline: { type: "boolean" },
      "game-cache": { type: "string" },
      profiles: { type: "string" },
      "save-history": { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      "Review NHL forward eligibility and defense sides without Convex. --season YYYYyyyy [--root directory] [--offline] [--game-cache directory] [--save-history roleRoot] [--profiles playerSnapshot.json]",
    );
    return;
  }
  if (!values.season || !/^20\d{6}$/.test(values.season))
    throw Error("Specify --season with both years, e.g. 20252026");
  const report = await collectForwardRoles(
    Number(values.season),
    values.root ?? defaultRoleRoot,
    new Date(),
    values.offline,
    values["game-cache"],
  );
  if (values["save-history"])
    await storeRoleHistory(values["save-history"], report);
  if (!values.profiles) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const profiles: (ForwardProfile & DefenseProfile)[] = JSON.parse(
    await readFile(values.profiles, "utf8"),
  );
  const review = await resolveForwardFallbacks(
    report,
    profiles,
    values.root ?? defaultRoleRoot,
    { offline: values.offline },
  );
  const plan = planForwardUpdates(profiles, review.players);
  const defensePlan = planDefenseUpdates(
    await fillShootingHands(profiles, values.root ?? defaultRoleRoot, {
      offline: values.offline,
    }),
    report.defense,
    await loadDefenseHistory(values.root ?? defaultRoleRoot, report.season),
  );
  console.log(
    JSON.stringify({ ...report, ...review, plan, defensePlan }, null, 2),
  );
}
void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
