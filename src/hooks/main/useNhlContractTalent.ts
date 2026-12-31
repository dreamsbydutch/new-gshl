"use client";

import { useMemo } from "react";
import { useQueries, useQuery } from "convex/react";
import type { NhlContractAnalyticsInput } from "../../lib/types/nhl-contract-analytics";
import type { NhlContractTalentPopulation } from "../../lib/types/nhl-contract-talent-view";
import { api } from "../../../convex/_generated/api";

/** One bounded, reactive season read, shared by every contract for that player. */
export function useNhlContractTalent(
  contracts: readonly NhlContractAnalyticsInput[],
  nightlyYear: number,
) {
  const seasons = useQuery(
    api.nhlContractAnalytics.rosterSeasons,
    contracts.length ? {} : "skip",
  );
  // Keep the query object stable when a render rebuilds an equivalent contract list.
  const years = (seasons ?? [])
    .filter(({ seasonStartYear: year }) =>
      contracts.some(
        (c) =>
          !c.nhlPlayerId ||
          (c.startSeasonStartYear <= year && c.expirySeasonStartYear >= year),
      ),
    )
    .map((s) => s.seasonStartYear)
    .join(",");
  const relevant = useMemo(() => {
    const selected = new Set(years.split(","));
    return (seasons ?? []).filter((s) =>
      selected.has(String(s.seasonStartYear)),
    );
  }, [seasons, years]);
  // Preserve the identity fallback when any contract lacks an NHL identifier.
  const nightly =
    contracts.every((c) => c.nhlPlayerId) &&
    relevant.some((s) => s.seasonStartYear === nightlyYear);
  const requests = useMemo(
    () =>
      Object.fromEntries(
        relevant
          .filter((s) => !nightly || s.seasonStartYear !== nightlyYear)
          .map((season) => [
            season.id,
            {
              query: api.nhlContractAnalytics.talentSeason,
              args: { seasonId: season.id },
            },
          ]),
      ),
    [relevant, nightly, nightlyYear],
  );
  const results = useQueries(requests);
  const { populations, error, pending } = useMemo(() => {
    const populations: NhlContractTalentPopulation[] = [];
    let error: string | null = null,
      pending = 0;
    for (const result of Object.values(results)) {
      if (result instanceof Error) error = result.message;
      else if (result === undefined) pending++;
      else populations.push(result as NhlContractTalentPopulation);
    }
    // recordedContractSeasons supplies this year's observations from the nightly file.
    if (nightly)
      populations.push({
        seasonStartYear: nightlyYear,
        currentSeasonStartYear:
          populations[0]?.currentSeasonStartYear ?? nightlyYear,
        observations: [],
        populationComplete: false,
        teamGames: null,
      });
    return { populations, error, pending };
  }, [results, nightly, nightlyYear]);
  return {
    populations,
    error,
    isLoading: (contracts.length > 0 && seasons === undefined) || pending > 0,
    loadedSeasons: populations.length,
    totalSeasons: relevant.length,
  };
}
