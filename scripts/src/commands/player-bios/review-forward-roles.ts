import { parseArgs } from "node:util";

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
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      "Review NHL forward eligibility (read-only). --season YYYYyyyy [--root directory] [--offline] [--game-cache directory]",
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
  console.log(JSON.stringify(report, null, 2));
}
void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
