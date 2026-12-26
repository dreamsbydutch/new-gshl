// Run with tsx and CONVEX_PROD_URL. Read-only public queries.
import { ConvexHttpClient } from "convex/browser";
import { writeFile } from "node:fs/promises";
import { leagueDay } from "../src/lib/utils/core/league-day.ts";
import { seasonHasStarted } from "../src/lib/utils/features/team-history.ts";
import {
  captainCandidates,
  captainInvestment,
  openingTalent,
  nextCaptainTenure,
  captainBonuses,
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
const contracts = new Map();
const history = new Map();
const today = leagueDay();
const started = seasons
  .filter((s) => seasonHasStarted(s.startDate, today))
  .sort((a, b) => Number(a.year) - Number(b.year));
for (const season of started) {
  const roster = teams.filter((t) => t.seasonId === season.id);
  if (!roster.length) continue;
  const year = Number(season.year);
  const priorYear = seasons.find((s) => Number(s.year) === year - 1);
  if (!priorYear) throw new Error("No prior NHL season for " + year);
  const nhl = await client.query("frontend:playerNhlStats", {
    where: { seasonId: priorYear.id },
  });
  const ratings = new Map(
    nhl
      .filter((row) => Number(row.overallRating) > 0)
      .map((row) => [row.playerId, Number(row.overallRating)]),
  );
  if (!ratings.size) throw new Error("Missing prior ratings for " + year);
  const opening = await client.query("frontend:playerDayStats", {
    where: { seasonId: season.id, date: season.startDate },
  });
  const draft = await client.query("frontend:draftPicks", {
    where: { seasonId: season.id },
  });
  for (const team of roster) {
    const talent = openingTalent(team.id, opening, draft, ratings);
    const rows = await client.query("frontend:playerSplitStats", {
      where: { gshlTeamId: team.id },
    });
    const ownerId = team.ownerId;
    if (!ownerId) continue;
    if (!contracts.has(ownerId))
      contracts.set(
        ownerId,
        await client.query("frontend:contracts", { where: { ownerId } }),
      );
    const investment = captainInvestment(
      team.id,
      ownerId,
      season.startDate,
      draft,
      contracts.get(ownerId),
    );
    const prior = history.get(ownerId);
    const consecutive = prior?.year === year - 1;
    const tenure = consecutive ? prior.tenure : new Map();
    const previousCaptainId = consecutive ? prior.captainId : undefined;
    const bonuses = captainBonuses(
      tenure,
      contracts.get(ownerId),
      ownerId,
      season.startDate,
    );

    const ids = [...new Set(rows.map((r) => r.playerId))];
    const replacements = Object.fromEntries(
      ids
        .filter((id) => talent[id] === undefined && ratings.has(id))
        .map((id) => [id, ratings.get(id)]),
    );
    const players = await client.query("frontend:playersByIds", { ids });
    const candidates = captainCandidates(
      rows,
      players,
      year,
      talent,
      bonuses,
      replacements,
      { previousCaptainId, investment },
    );
    for (const candidate of candidates) {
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
      if (!candidate.starter)
        console.log("Replacement", year, candidate.fullName);
      if ((talent[candidate.id] ?? replacements[candidate.id]) == null)
        console.log("Unrated selection", year, candidate.fullName);
      results[team.id] = {
        id: candidate.id,
        fullName: candidate.fullName,
        role: candidate.role,
        ...(season.endDate >= today
          ? {
              through: candidate.last,
              talent,
              bonuses,
              replacements,
              investment,
              previousCaptainId,
            }
          : {}),
      };
      const incumbent = candidates.find((row) => row.incumbent);
      if (incumbent && !candidate.incumbent)
        console.log(
          "Challenger",
          year,
          incumbent.fullName,
          candidate.fullName,
          (candidate.score - incumbent.score).toFixed(2),
        );
      break;
    }
    history.set(ownerId, {
      year,
      tenure: nextCaptainTenure(rows, tenure),
      captainId: results[team.id]?.id,
    });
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
