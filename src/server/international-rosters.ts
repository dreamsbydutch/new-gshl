import "server-only";
import { unstable_cache } from "next/cache";
import { callConvex } from "@gshl-lib/data/convex-store";
import type { NhlTalentProfile } from "../lib/types/nhl-current-talent";
import { getNhlOrganizations } from "./nhl";
import { parseConditionalNhlTalentArtifact } from "../lib/utils/domain/nhl-conditional-talent";
import { parseNhlGoalieUsageArtifact } from "../lib/utils/domain/nhl-goalie-usage";
import { parseNhlLineupUsageArtifact } from "../lib/utils/domain/nhl-lineup-usage";
import {
  buildProjectedNhlLineupGar,
  indexProjectedNhlLineupGar,
} from "../lib/utils/domain/nhl-projected-lineup-gar";
import { supportsNhlWar2 } from "../lib/utils/domain/nhl-war2";
import rateJson from "../lib/data/nhl-conditional-talent.json";
import usageJson from "../lib/data/nhl-lineup-usage.json";
import goalieJson from "../lib/data/nhl-goalie-usage.json";

const rate = parseConditionalNhlTalentArtifact(rateJson);
const usage = parseNhlLineupUsageArtifact(usageJson);
const goalie = parseNhlGoalieUsageArtifact(goalieJson);

// Only cache the shared player pool. Authentication happens on every request.
export const getInternationalRosterPool = unstable_cache(
  async (year: number) => {
    if (
      !supportsNhlWar2(rate) ||
      [rate, usage, goalie].some((model) => model.cutoffYear !== year)
    )
      return { stale: true, players: [] };
    const [organizations, players] = await Promise.all([
      getNhlOrganizations(year * 10000 + year + 1),
      callConvex<Omit<NhlTalentProfile, "overallRating">[]>(
        "query",
        "data:list",
        {
          table: "players",
          where: { isActive: true },
          fields: [
            "nhlApiId",
            "fullName",
            "nhlTeam",
            "posGroup",
            "country",
            "handedness",
            "nhlPos",
          ],
          take: 3001,
        },
      ),
    ]);
    if (players.length > 3000) throw Error("Active player limit exceeded");
    const projections = indexProjectedNhlLineupGar(
      buildProjectedNhlLineupGar(
        organizations,
        rate,
        usage,
        year + 1,
        "projected",
        goalie,
        "war2",
      ),
    );
    const seen = new Set<number>();
    return {
      stale: false,
      players: players.flatMap((p) => {
        const nhlPlayerId = Number(p.nhlApiId);
        const projection = projections.get(nhlPlayerId);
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
        return [
          {
            id: p.id,
            nhlPlayerId,
            playerName: p.fullName,
            nhlTeam,
            position: p.posGroup,
            positions: p.nhlPos ?? [],
            hand: p.handedness,
            country: p.country,
            rating: projection.gar,
          },
        ];
      }),
    };
  },
  ["international-roster-pool-v1"],
  { revalidate: 1800 },
);
