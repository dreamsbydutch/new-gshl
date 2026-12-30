"use client";
import { useMemo, useState } from "react";
import { useInternationalRosterPool } from "../main/useInternationalRosterPool";
import {
  projectRosters,
  projectedCountry,
  rosterExperience,
  type Candidate,
} from "../../lib/utils/features/international-rosters";

export function useInternationalRosters() {
  const { data, isLoading, error, retry } = useInternationalRosterPool();
  const [selected, select] = useState("Canada");
  const [includeEstimates, setIncludeEstimates] = useState(true);

  const pools = useMemo(() => {
    const result = new Map<string, Candidate[]>();
    for (const player of data?.players ?? []) {
      const { country, estimatedCountry } = projectedCountry(
        player.nhlPlayerId,
        player.hockeyNationality,
        player.provisional,
      );
      if (!country) continue;
      const pool = result.get(country) ?? [];
      pool.push({
        ...player,
        estimatedCountry,
        experience: rosterExperience(
          player.nhlPlayerId,
          country,
          player.birthYear,
        ),
      });
      result.set(country, pool);
    }
    return result;
  }, [data]);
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
    stale: data?.stale,
    error,
    retry,
    rosters,
    country,
    countries,
    select,
    includeEstimates,
    setIncludeEstimates,
  };
}
