import "server-only";
import { unstable_cache } from "next/cache";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { Doc } from "../../convex/_generated/dataModel";
import { getNhlOrganizations } from "./nhl";
import {
  HOCKEY_RATINGS_URL,
  hockeyRatingsSchema,
} from "../lib/utils/domain/hockey-ratings";
import { talentRatings } from "../lib/utils/domain/hockey-value";

async function loadHockeyRatings() {
  const response = await fetch(HOCKEY_RATINGS_URL, { cache: "no-store" });
  if (!response.ok) throw Error("Hockey ratings are unavailable");
  return hockeyRatingsSchema.parse(await response.json());
}

// Cache only the slow-changing roster/nationality directory. Ratings are always fetched fresh.
const getInternationalDirectory = unstable_cache(
  async (year: number) => {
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
    // Anyone an NHL club holds can be picked, whatever their ice time.
    const signed = new Map(
      organizations.teams.flatMap((team) =>
        team.roster.map((p) => [p.nhlPlayerId, p.position] as const),
      ),
    );
    const seen = new Set<number>();
    return players.flatMap((p) => {
      const nhlPlayerId = Number(p.nhlApiId);
      const nhlTeam = p.nhlTeam?.filter((t) => t.trim());
      if (
        signed.get(nhlPlayerId) !== p.posGroup ||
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
        },
      ];
    });
  },
  ["international-roster-directory-v1"],
  { revalidate: 1800 },
);

export async function getInternationalRosterPool(year: number) {
  const [ratings, directory] = await Promise.all([
    loadHockeyRatings(),
    getInternationalDirectory(year),
  ]);
  if (ratings.season !== year + 1) return { stale: true, players: [] };
  const talents = talentRatings(ratings);
  const sidesByPlayer = new Map(
    ratings.rows.map((row) => [row.nhlPlayerId, row.sides]),
  );
  return {
    stale: false,
    players: directory.flatMap((p) => {
      const talent = talents.get(p.nhlPlayerId);
      if (talent?.position !== p.position) return [];
      return [
        {
          ...p,
          rating: talent.rating,
          sides: sidesByPlayer.get(p.nhlPlayerId) ?? null,
        },
      ];
    }),
  };
}
