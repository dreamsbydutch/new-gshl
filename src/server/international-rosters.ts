import "server-only";
import { unstable_cache } from "next/cache";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { Doc } from "../../convex/_generated/dataModel";
import { getNhlOrganizations } from "./nhl";
import {
  HOCKEY_RATINGS_URL,
  hockeyRatingsSchema,
} from "../lib/utils/domain/hockey-ratings";
import {
  buildHockeyLineups,
  hockeyRates,
} from "../lib/utils/domain/hockey-value";
import { parseNhlGoalieUsageArtifact } from "../lib/utils/domain/nhl-goalie-usage";
import { parseNhlLineupUsageArtifact } from "../lib/utils/domain/nhl-lineup-usage";
import usageJson from "../lib/data/nhl-lineup-usage.json";
import goalieJson from "../lib/data/nhl-goalie-usage.json";

const usage = parseNhlLineupUsageArtifact(usageJson);
const goalie = parseNhlGoalieUsageArtifact(goalieJson);

async function loadHockeyRatings() {
  const response = await fetch(HOCKEY_RATINGS_URL, { cache: "no-store" });
  if (!response.ok) throw Error("Hockey ratings are unavailable");
  return hockeyRatingsSchema.parse(await response.json());
}

// Only cache the shared player pool. Authentication happens on every request.
export const getInternationalRosterPool = unstable_cache(
  async (year: number) => {
    const ratings = await loadHockeyRatings();
    const rates = hockeyRates(ratings);
    const talent = new Map(
      ratings.rows.map((row) => [row.nhlPlayerId, row.talent?.rating]),
    );
    if (
      ratings.season !== year + 1 ||
      !rates.size ||
      [usage, goalie].some((model) => model.cutoffYear !== year)
    )
      return { stale: true, players: [] };
    const [organizations, players, nationalities] = await Promise.all([
      getNhlOrganizations(year * 10000 + year + 1),
      callConvex<
        (Pick<
          Doc<"players">,
          | "nhlApiId"
          | "fullName"
          | "nhlTeam"
          | "posGroup"
          | "handedness"
          | "nhlPos"
        > & { id: string })[]
      >("query", "data:list", {
        table: "players",
        where: { isActive: true },
        fields: [
          "nhlApiId",
          "fullName",
          "nhlTeam",
          "posGroup",
          "handedness",
          "nhlPos",
        ],
        take: 3001,
      }),
      callConvex<
        {
          playerId: string;
          nhlApiId?: string;
          hockeyNationality: string;
          event: string;
        }[]
      >("query", "data:list", {
        table: "intlPlayerNationalities",
        fields: ["playerId", "nhlApiId", "hockeyNationality", "event"],
        take: 5001,
      }),
    ]);
    const byPlayer = new Map(nationalities.map((row) => [row.playerId, row]));
    if (nationalities.length > 5000 || byPlayer.size !== nationalities.length)
      throw Error("Invalid hockey nationality directory");
    if (players.length > 3000) throw Error("Active player limit exceeded");
    // Only players with a place in their club's lineup have ice time to value.
    const lineups = new Map(
      buildHockeyLineups(organizations, rates, usage, goalie, year + 1).flatMap(
        (team) => team.selected.map((p) => [p.nhlPlayerId, p] as const),
      ),
    );
    const seen = new Set<number>();
    return {
      stale: false,
      players: players.flatMap((p) => {
        const nhlPlayerId = Number(p.nhlApiId);
        const projection = lineups.get(nhlPlayerId);
        const nhlTeam = p.nhlTeam?.filter((t) => t.trim());
        if (
          projection?.position !== p.posGroup ||
          projection.gar == null ||
          !Number.isFinite(projection.gar) ||
          !nhlTeam?.length ||
          seen.has(nhlPlayerId)
        )
          return [];
        seen.add(nhlPlayerId);
        const linked = byPlayer.get(p.id);
        const nationality =
          linked?.nhlApiId && linked.nhlApiId !== p.nhlApiId
            ? undefined
            : linked;
        return [
          {
            id: p.id,
            nhlPlayerId,
            playerName: p.fullName,
            nhlTeam,
            position: p.posGroup,
            positions: p.nhlPos ?? [],
            hand: p.handedness,
            hockeyNationality: nationality?.hockeyNationality,
            provisional: nationality?.event === "dual-primary",
            rating: projection.gar,
            talent: talent.get(nhlPlayerId) ?? null,
          },
        ];
      }),
    };
  },
  ["international-roster-pool-v5"],
  { revalidate: 1800 },
);
