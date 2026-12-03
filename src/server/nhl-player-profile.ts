import "server-only";
import {
  NHL_PLAYER_REFRESH_SECONDS,
  projectNhlPlayerProfile,
} from "../lib/utils/features/nhl-player-profile";
import { z } from "zod";

const teamsSchema = z.object({
  data: z.array(z.object({ fullName: z.string(), triCode: z.string() })),
});

export async function getNhlPlayerProfile(playerId: string) {
  if (!/^\d{7}$/.test(playerId)) throw new Error("Invalid NHL player ID");
  const response = await fetch(
    `https://api-web.nhle.com/v1/player/${playerId}/landing`,
    {
      next: { revalidate: NHL_PLAYER_REFRESH_SECONDS },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("NHL player unavailable");
  const teamsResponse = await fetch("https://api.nhle.com/stats/rest/en/team", {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const teams = teamsResponse?.ok
    ? teamsSchema.safeParse(await teamsResponse.json())
    : null;
  return projectNhlPlayerProfile(
    await response.json(),
    teams?.success ? teams.data.data : [],
  );
}
