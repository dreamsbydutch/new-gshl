// Run with tsx and CONVEX_PROD_URL. Read-only public queries.
import { ConvexHttpClient } from "convex/browser";
import { writeFile } from "node:fs/promises";
import {
  captainCandidates,
  eligibleCaptain,
} from "../src/lib/utils/features/season-captain.ts";

const target = process.env.CONVEX_PROD_URL;
if (
  !target ||
  (target === process.env.NEXT_PUBLIC_CONVEX_URL &&
    process.env.CONVEX_DEPLOYMENT?.startsWith("dev:"))
)
  throw new Error(
    "Set a verified production target distinct from development.",
  );
const client = new ConvexHttpClient(target);
const seasons = await client.query("frontend:seasons", {});
const teams = await client.query("frontend:teams", {});
const results = {};
for (const season of seasons.filter(
  (s) => s.startDate && s.startDate <= new Date().toISOString().slice(0, 10),
)) {
  const roster = teams.filter((t) => t.seasonId === season.id);
  for (const team of roster) {
    const rows = await client.query("frontend:playerSplitStats", {
      where: { gshlTeamId: team.id },
    });
    const ids = [...new Set(rows.map((r) => r.playerId))];
    const players = await client.query("frontend:playersByIds", { ids });
    for (const candidate of captainCandidates(rows, players, season.year)) {
      const args = { seasonId: season.id, playerId: candidate.id };
      let moves = await client.query("playerHistory:indexedTransactions", args);
      if (moves === null) {
        moves = [];
        let cursor = null;
        do {
          const page = await client.query("playerHistory:transactions", {
            ...args,
            cursor,
          });
          moves.push(...page.moves);
          cursor = page.cursor;
        } while (cursor);
      }
      if (!eligibleCaptain(team.id, moves, candidate)) continue;
      results[team.id] = {
        id: candidate.id,
        fullName: candidate.fullName,
        role: candidate.role,
        ...(season.endDate >= new Date().toISOString().slice(0, 10)
          ? { through: candidate.last }
          : {}),
      };
      break;
    }
  }
  console.log(
    season.year,
    roster.filter((t) => results[t.id]).length,
    roster.length,
  );
}
await writeFile(
  "src/lib/config/season-captains.json",
  JSON.stringify(results, null, 2) + "\n",
);
