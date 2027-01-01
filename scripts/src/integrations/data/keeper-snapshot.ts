import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import {
  capturedCli,
  readProductionOperatorQuery as query,
} from "./production-operator-cli";
import { readHistoricalSeason } from "./historical-season-cache";
import type { KeeperSource } from "../../runtime/keeper-talent";

// Only the current competition and active profiles are writable. Old NHL
// seasons supply training examples. This never reads fantasy starts or contracts.
export async function keeperSnapshot(year: number): Promise<KeeperSource> {
  const seasons = (await query(
    'return (await ctx.db.query("seasons").take(60)).map(s=>[Number(s.year),s._id,s.isActive])',
  )) as [number, string, boolean][];
  const activeYears = seasons.filter((s) => s[2]);
  if (activeYears.length !== 1 || activeYears[0][0] !== year)
    throw Error("Expected the active season");
  const years = new Map(seasons.map(([y, id]) => [y, id]));
  const seasonId = years.get(year);
  if (!seasonId || years.size !== seasons.length || seasons.length >= 60)
    throw Error("Invalid season inventory");
  const players: KeeperSource["players"] = [];
  const games: KeeperSource["games"] = {};
  const lines: KeeperSource["lines"] = [];
  for (const active of [true, false]) {
    const rows = (await query(
      `return (await ctx.db.query("players").withIndex("by_isActive",q=>q.eq("isActive",${active})).take(6000)).map(({_id,isActive,nhlPos,posGroup,birthday,salary,overallRating,overallRk,currentRating,currentRk})=>({_id,isActive,nhlPos,posGroup,birthday,salary,overallRating,overallRk,currentRating,currentRk}))`,
    )) as KeeperSource["players"];
    if (rows.length >= 6000) throw Error("Profile scope truncated");
    players.push(...rows);
  }
  const clubs = (await query(
    `const rows=await ctx.db.query("nhlTeamSeasonStatLines").withIndex("by_seasonId",q=>q.eq("seasonId",${JSON.stringify(seasonId)})).take(50); return await Promise.all(rows.map(async r=>[(await ctx.db.get(r.nhlTeamId)).abbr,r.GP]))`,
  )) as [string, number][];
  if (!clubs.length || clubs.length >= 50) throw Error("Missing team games");
  for (const [abbr, gp] of clubs) games[abbr] = gp;
  const deployment = "polished-tern-709";
  const url = `https://${deployment}.convex.cloud`;
  const client = new ConvexHttpClient(url, { logger: false });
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
    throw Error("Missing deployment credential");
  const historical = makeFunctionReference<"query">(
    "maintenanceScope:historicalSeasonRows",
  );
  let next = 2009;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (next <= year) {
        const y = next++,
          id = years.get(y);
        if (!id) throw Error("Missing NHL year " + y);
        const cached =
          y < year
            ? await readHistoricalSeason<KeeperSource["lines"][number]>(
                [url, "playerNhlStatLines", id],
                (knownDigest) =>
                  client
                    .query(historical, {
                      serverSecret,
                      seasonId: id,
                      table: "playerNhlStatLines",
                      ...(knownDigest ? { knownDigest } : {}),
                    })
                    .catch(() => {
                      throw Error("Historical NHL query failed");
                    }),
              )
            : null;
        const rows =
          cached ??
          ((await query(
            `return (await ctx.db.query("playerNhlStatLines").withIndex("by_seasonId",q=>q.eq("seasonId",${JSON.stringify(id)})).take(1800)).map(({_id,playerId,seasonId,age,posGroup,nhlTeam,GP,G,A,P,PPP,SOG,HIT,BLK,TOI,GA,SA,SV,W,seasonRating,overallRating,salary})=>({_id,playerId,seasonId,age,posGroup,nhlTeam,GP,G,A,P,PPP,SOG,HIT,BLK,TOI,GA,SA,SV,W,seasonRating,overallRating,salary}))`,
          )) as KeeperSource["lines"]);
        if (!rows.length || rows.length >= 1800)
          throw Error("NHL season incomplete " + y);
        lines.push(...rows.map((row) => ({ ...row, year: y })));
      }
    }),
  );
  lines.sort((a, b) => a.year - b.year || a.playerId.localeCompare(b.playerId));
  players.sort((a, b) => a._id.localeCompare(b._id));
  return { year, seasonId, games, players, lines };
}
