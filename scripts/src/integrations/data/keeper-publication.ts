import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { capturedCli } from "./production-operator-cli";
import {
  calculateRating,
  type KeeperSource,
} from "../../../../src/lib/ratings";

export function keeperChanges(source: KeeperSource) {
  const profiles = new Map(source.players.map((p) => [p._id, p]));
  const lines = new Map(
    source.lines
      .filter((r) => r.year === source.year)
      .map(({ year: _, ...r }) => [r._id, r]),
  );
  const overall = calculateRating({ kind: "player-overall", source });
  return calculateRating({ kind: "keeper-salary", source }).map(
    ({ playerId, lineId, overallRk, overallRating, salary }) => ({
      player: profiles.get(playerId)!,
      line: lineId ? lines.get(lineId)! : null,
      next: {
        overallRk,
        overallRating,
        salary,
        ...overall.get(playerId)!,
      },
    }),
  );
}

export async function publishKeepers(source: KeeperSource, apply: boolean) {
  const rows = keeperChanges(source);
  const target = "polished-tern-709";
  const client = new ConvexHttpClient("https://" + target + ".convex.cloud", {
    logger: false,
  });
  const serverSecret = (
    await capturedCli([
      "env",
      "get",
      "CONVEX_SERVER_SECRET",
      "--deployment",
      target,
    ])
  ).trim();
  if (!serverSecret) throw Error("Missing deployment credential");
  const ref = makeFunctionReference<"mutation">(
    "gshlImpactRatings:publishKeeperBatch",
  );
  const result = {
    total: 0,
    updated: 0,
    wouldUpdate: 0,
    lines: rows.filter((r) => r.line).length,
    unrated: rows.filter((r) => r.next.overallRating === null).length,
  };
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const response = await client
      .mutation(ref, {
        serverSecret,
        seasonId: source.seasonId,
        rows: batch,
        apply,
      })
      .catch(() => {
        throw Error("Keeper request rejected at batch offset " + i);
      });
    if (
      response.total !== batch.length ||
      (!apply && response.updated) ||
      (apply && response.wouldUpdate)
    )
      throw Error("Keeper response mismatch");
    result.total += response.total;
    result.updated += response.updated;
    result.wouldUpdate += response.wouldUpdate;
  }
  return result;
}
