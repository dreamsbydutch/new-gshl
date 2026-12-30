"use client";
import { useMemo, useState } from "react";
import { useProjectedNhlPlayers } from "./useNhlProjectedTalentRankings";
import {
  projectRosters,
  projectedCountry,
  type Candidate,
} from "../../lib/utils/features/international-rosters";

export function useInternationalRosters() {
  const { data, organizations, projectedPlayers, stale } =
    useProjectedNhlPlayers();
  const { players } = data;
  const isLoading = data.isLoading || organizations.isLoading;
  const [selected, select] = useState("Canada");
  const [includeEstimates, setIncludeEstimates] = useState(true);

  const pools = useMemo(() => {
    const result = new Map<string, Candidate[]>();
    if (isLoading || stale) return result;
    const seen = new Set<number>();
    for (const player of players) {
      const id = player.nhlPlayerId;
      if (!id) continue;
      const { country, estimatedCountry } = projectedCountry(
        id,
        player.country,
      );
      const projection = projectedPlayers.get(id);
      if (
        !country ||
        seen.has(id) ||
        projection?.position !== player.position
      )
        continue;
      const rating = projection.gar;
      if (rating == null || !Number.isFinite(rating)) continue;
      seen.add(id);
      const pool = result.get(country) ?? [];
      pool.push({ ...player, rating, estimatedCountry });
      result.set(country, pool);
    }
    return result;
  }, [players, isLoading, stale, projectedPlayers]);
  const countries = [...pools.keys()].sort();
  const country = pools.has(selected) ? selected : countries[0];
  const rosters = useMemo(
    () =>
      projectRosters(
        (pools.get(country ?? "") ?? []).filter(
          (p) => includeEstimates || !p.estimatedCountry,
        ),
      ),
    [pools, country, includeEstimates],
  );
  return {
    isLoading,
    stale,
    error: organizations.error,
    retry: organizations.retry,
    rosters,
    country,
    countries,
    select,
    includeEstimates,
    setIncludeEstimates,
  };
}
