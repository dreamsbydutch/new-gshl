import "server-only";
import { unstable_cache } from "next/cache";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { Doc } from "../../convex/_generated/dataModel";
import type { HockeySides } from "../lib/types/hockey-ratings";
import { getNhlOrganizations } from "./nhl";

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function toSides(
  offense: unknown,
  defense: unknown,
  powerPlay: unknown,
  penaltyKill: unknown,
): HockeySides | null {
  const o = asNumber(offense);
  const d = asNumber(defense);
  const pp = asNumber(powerPlay);
  const pk = asNumber(penaltyKill);
  if (o == null && d == null && pp == null && pk == null) return null;
  return { offense: o, defense: d, powerPlay: pp, penaltyKill: pk };
}

// Cache only the slow-changing NHL organization roster & nationality directory.
// Player ratings are always read directly from the Convex players table.
const getExternalContext = unstable_cache(
  async (year: number) => {
    const [organizations, nationalities] = await Promise.all([
      getNhlOrganizations(year * 10000 + year + 1),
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
    if (nationalities.length > 5000)
      throw Error("Invalid hockey nationality directory");
    const signedEntries = organizations.teams.flatMap((team) =>
      team.roster.map((p) => [p.nhlPlayerId, p.position] as const),
    );
    return { signedEntries, nationalities };
  },
  ["international-roster-context-v1"],
  { revalidate: 1800 },
);

export async function getInternationalRosterPool(year: number) {
  const [{ signedEntries, nationalities }, players] = await Promise.all([
    getExternalContext(year),
    callConvex<
      (Pick<
        Doc<"players">,
        | "nhlApiId"
        | "fullName"
        | "nhlTeam"
        | "posGroup"
        | "handedness"
        | "nhlPos"
        | "hockeyRating"
        | "hockeyOffense"
        | "hockeyDefense"
        | "hockeyPowerPlay"
        | "hockeyPenaltyKill"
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
        "hockeyRating",
        "hockeyOffense",
        "hockeyDefense",
        "hockeyPowerPlay",
        "hockeyPenaltyKill",
      ],
      take: 3001,
    }),
  ]);
  if (players.length > 3000) throw Error("Active player limit exceeded");
  const byPlayer = new Map(nationalities.map((row) => [row.playerId, row]));
  if (byPlayer.size !== nationalities.length)
    throw Error("Invalid hockey nationality directory");
  const signed = new Map(signedEntries);
  const seen = new Set<number>();

  const rated = players.flatMap((p) => {
    const nhlPlayerId = Number(p.nhlApiId);
    const rating = asNumber(p.hockeyRating);
    const nhlTeam = p.nhlTeam?.filter((t) => t.trim());
    if (
      rating == null ||
      signed.get(nhlPlayerId) !== p.posGroup ||
      !nhlTeam?.length ||
      seen.has(nhlPlayerId)
    )
      return [];
    seen.add(nhlPlayerId);
    const linked = byPlayer.get(p.id);
    const nationality =
      linked?.nhlApiId && linked.nhlApiId !== p.nhlApiId ? undefined : linked;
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
        rating,
        sides: toSides(
          p.hockeyOffense,
          p.hockeyDefense,
          p.hockeyPowerPlay,
          p.hockeyPenaltyKill,
        ),
      },
    ];
  });

  return { stale: rated.length === 0, players: rated };
}
