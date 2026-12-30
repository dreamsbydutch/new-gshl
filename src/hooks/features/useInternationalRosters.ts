"use client";
import { useMemo, useState } from "react";
import { useNhlTalentPlayers } from "../main/useNhlTalentPlayers";
import { useNightlyTalent } from "../main/useNightlyTalent";
import {
  currentTalentObservation,
  snapshotCurrentNhlTalent,
} from "../../lib/utils/domain/nhl-current-talent";
import { parseConditionalNhlTalentArtifact } from "../../lib/utils/domain/nhl-conditional-talent";
import { supportsNhlWar2 } from "../../lib/utils/domain/nhl-war2";
import json from "../../lib/data/nhl-conditional-talent.json";
import {
  projectRosters,
  rosterCountry,
  type Candidate,
} from "../../lib/utils/features/international-rosters";

const model = parseConditionalNhlTalentArtifact(json);
const positions = new Map(
  model.profiles.map((p) => [p.nhlPlayerId, p.position]),
);
export function useInternationalRosters() {
  const { players, isLoading, seasonStartYear, currentTalent } =
    useNhlTalentPlayers();
  const nightly = useNightlyTalent();
  const [selected, select] = useState("Canada");
  const stale = !supportsNhlWar2(model) || model.cutoffYear !== seasonStartYear;
  const pools = useMemo(() => {
    const result = new Map<string, Candidate[]>();
    if (isLoading || stale) return result;
    const observations = new Map(
      currentTalent?.observations.map((r) => [r.playerId, r]),
    );
    const seen = new Set<number>();
    for (const player of players) {
      const country = rosterCountry(player.country);
      const id = player.nhlPlayerId;
      if (
        !country ||
        !id ||
        seen.has(id) ||
        !["F", "D", "G"].includes(player.position) ||
        (positions.has(id) && positions.get(id) !== player.position)
      )
        continue;
      const observation = currentTalentObservation(
        player,
        seasonStartYear,
        player.position === "G" ? undefined : observations.get(player.id),
        nightly,
      );
      const rating = snapshotCurrentNhlTalent(
        model,
        id,
        seasonStartYear + 1,
        observation,
        "war2",
        nightly,
      ).ratePer60;
      if (rating == null || !Number.isFinite(rating)) continue;
      seen.add(id);
      const pool = result.get(country) ?? [];
      pool.push({ ...player, rating });
      result.set(country, pool);
    }
    return result;
  }, [players, isLoading, stale, currentTalent, seasonStartYear, nightly]);
  const countries = [...pools.keys()].sort();
  const country = pools.has(selected) ? selected : countries[0];
  const rosters = useMemo(
    () => projectRosters(pools.get(country ?? "") ?? []),
    [pools, country],
  );
  return { isLoading, stale, rosters, country, countries, select };
}
