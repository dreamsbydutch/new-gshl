import { useMemo } from "react";
import { useQueries, type RequestForQueries } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { GSHLTeam, TeamAward } from "@gshl-types";
import { useAwards } from "./useAward";
import { usePlayerAwards } from "./usePlayerAward";

export function usePlayerAwardHistory(
  playerId: string,
  seasonIds: readonly string[],
) {
  const current = usePlayerAwards({ playerId });
  const legacy = useAwards({ winnerId: playerId });
  const key = [...new Set(seasonIds)].sort().join(",");
  const requests = useMemo(() => {
    const requests: RequestForQueries = {};
    for (const seasonId of key.split(",").filter(Boolean)) {
      const args = { where: { seasonId } };
      requests[`teams-${seasonId}`] = { query: api.frontend.teams, args };
      requests[`awards-${seasonId}`] = { query: api.frontend.teamAwards, args };
    }
    return requests;
  }, [key]);
  const results: Record<string, unknown> = useQueries(requests);
  const teams: GSHLTeam[] = [];
  const trophies: TeamAward[] = [];
  for (const seasonId of seasonIds) {
    const teamRows = results[`teams-${seasonId}`];
    const awardRows = results[`awards-${seasonId}`];
    if (Array.isArray(teamRows)) teams.push(...(teamRows as GSHLTeam[]));
    if (Array.isArray(awardRows)) trophies.push(...(awardRows as TeamAward[]));
  }
  return {
    personal: [...current.data, ...legacy.data],
    personalLoading: current.isLoading || legacy.isLoading,
    teamLoading: Object.values(results).some((value) => value === undefined),
    teamError: Object.values(results).some((value) => value instanceof Error),
    teams,
    trophies,
  };
}
