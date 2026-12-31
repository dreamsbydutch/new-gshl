import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { capturedCli } from "./production-operator-cli";
import {
  planForwardUpdates,
  type ForwardProfile,
} from "../../domains/maintenance/forward-updates";
import {
  planDefenseUpdates,
  type DefenseProfile,
} from "../../domains/maintenance/defense-sides";
import { collectScheduledForwardRoles } from "../nhl/forward-roles";
import {
  fillShootingHands,
  loadDefenseHistory,
  requireRoleHistory,
  resolveForwardFallbacks,
  storeRoleHistory,
} from "../nhl/forward-fallbacks";
import { HockeyDataCache, type OfficialGame } from "../nhl/game-value-source";

export async function refreshForwardPositions(
  state: string,
  season: number,
  games: readonly OfficialGame[],
  apply: boolean,
  log: (message: string) => void,
) {
  const root = join(state, "forward-roles");
  const report = await collectScheduledForwardRoles(
    season,
    root,
    games,
    new HockeyDataCache(join(root, "games")),
  );
  if (!report.games || !report.previews || !report.players.length)
    throw Error("Missing NHL forward sources");
  const target = "polished-tern-709";
  const serverSecret = (
    await capturedCli([
      "env",
      "get",
      "CONVEX_SERVER_SECRET",
      "--deployment",
      target,
    ])
  ).trim();
  if (!serverSecret || /[\r\n]/.test(serverSecret))
    throw Error("Production credential unavailable");
  const client = new ConvexHttpClient("https://" + target + ".convex.cloud", {
    logger: false,
  });
  const list = makeFunctionReference<
    "query",
    { serverSecret: string; table: string; fields: string[] },
    (ForwardProfile & DefenseProfile)[]
  >("data:list");
  const patch = makeFunctionReference<
    "mutation",
    {
      serverSecret: string;
      table: string;
      rows: {
        id: string;
        data: { nhlPos: string[] } | { defenseSides: string[] };
      }[];
    },
    { updated: number }
  >("maintenanceScope:patchRowsById");
  const read = async () =>
    fillShootingHands(
      await client.query(list, {
        serverSecret,
        table: "players",
        fields: [
          "nhlApiId",
          "isActive",
          "posGroup",
          "nhlPos",
          "handedness",
          "defenseSides",
        ],
      }),
      root,
    );
  const players = await read();
  const review = await resolveForwardFallbacks(report, players, root);
  requireRoleHistory(review);
  const defenseHistory = await loadDefenseHistory(root, season);
  if (apply) await storeRoleHistory(root, report);
  const planAll = (rows: Awaited<ReturnType<typeof read>>) => {
    const forwards = planForwardUpdates(rows, review.players);
    const defense = planDefenseUpdates(rows, report.defense, defenseHistory);
    return {
      ...forwards,
      defense,
      updates: [...forwards.updates, ...defense.updates],
    };
  };
  const plan = planAll(players);
  const recheck = async () => planAll(await read());
  log(
    "role history " +
      review.historySeasons.join(",") +
      "; unavailable profiles " +
      review.missingProfiles +
      ", rosters " +
      review.missingRosters,
  );
  log(
    "positions: " +
      report.previews +
      "/" +
      report.games +
      " previews, " +
      report.players.length +
      " forwards, " +
      plan.held +
      " held, " +
      plan.unmatched +
      " unmatched, " +
      plan.ambiguous +
      " ambiguous, " +
      plan.updates.length +
      " pending",
  );
  log(
    "defense sides: " +
      plan.defense.selections.length +
      " defensemen, " +
      plan.defense.selections.filter((s) => !s.sides.length).length +
      " unresolved, " +
      plan.defense.updates.length +
      " pending",
  );
  if (!apply || !plan.updates.length) return;
  await writeFile(
    join(root, "changes-" + Date.now() + ".json"),
    JSON.stringify({
      season,
      through: games.at(-1)?.gameDate,
      updates: plan.updates,
    }),
    { flag: "wx" },
  );
  if (
    JSON.stringify((await recheck()).updates) !== JSON.stringify(plan.updates)
  )
    throw Error("Position plan changed");
  for (let i = 0; i < plan.updates.length; i += 25) {
    const rows = plan.updates
      .slice(i, i + 25)
      .map(({ id, data }) => ({ id, data }));
    const result = await client.mutation(patch, {
      serverSecret,
      table: "players",
      rows,
    });
    if (result.updated !== rows.length) throw Error("Position batch mismatch");
  }
  if ((await recheck()).updates.length)
    throw Error("Position verification failed");
  log("positions verified: " + plan.updates.length + " updated");
}
