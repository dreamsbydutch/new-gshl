"use client";
import { nhlWar } from "../../lib/utils/domain/nhl-war-units";
import { historicalSeasonWar } from "../../lib/utils/domain/nhl-recorded-war";
import { useMemo, useState } from "react";
import { useNhlTalentPlayers } from "../main/useNhlTalentPlayers";
import { useNhlOrganizations } from "../main/useNhlOrganizations";
import {
  currentTalentObservation,
  snapshotCurrentNhlTalent,
} from "../../lib/utils/domain/nhl-current-talent";
import { useNightlyTalent } from "../main/useNightlyTalent";
import { parseConditionalNhlTalentArtifact } from "../../lib/utils/domain/nhl-conditional-talent";
import {
  parseNhlTalentForecastArtifact,
  predictNhlContractTalent,
} from "../../lib/utils/domain/nhl-contract-talent-forecast";
import rateJson from "../../lib/data/nhl-conditional-talent.json";
import annualJson from "../../lib/data/nhl-contract-talent-forecast.json";
import averageJson from "../../lib/data/nhl-average-talent.json";
import usageJson from "../../lib/data/nhl-lineup-usage.json";
import goalieUsageJson from "../../lib/data/nhl-goalie-usage.json";
import { parseNhlGoalieUsageArtifact } from "../../lib/utils/domain/nhl-goalie-usage";
import { parseNhlLineupUsageArtifact } from "../../lib/utils/domain/nhl-lineup-usage";
import {
  buildProjectedNhlLineupGar,
  indexProjectedNhlLineupGar,
} from "../../lib/utils/domain/nhl-projected-lineup-gar";
import {
  parseAverageNhlTalentArtifact,
  predictAverageNhlTalent,
} from "../../lib/utils/domain/nhl-average-talent";
import {
  predictNhlWar2,
  supportsNhlWar2,
} from "../../lib/utils/domain/nhl-war2";
const rate = parseConditionalNhlTalentArtifact(rateJson);
const profiles = new Map(rate.profiles.map((p) => [p.nhlPlayerId, p]));
const annual = parseNhlTalentForecastArtifact(annualJson);
const average = parseAverageNhlTalentArtifact(averageJson);
const usage = parseNhlLineupUsageArtifact(usageJson);
const goalieUsage = parseNhlGoalieUsageArtifact(goalieUsageJson);
export function useProjectedNhlPlayers() {
  const data = useNhlTalentPlayers();
  const stale =
    !supportsNhlWar2(rate) ||
    data.seasonStartYear !== rate.cutoffYear ||
    data.seasonStartYear !== usage.cutoffYear ||
    data.seasonStartYear !== average.cutoffYear ||
    data.seasonStartYear !== goalieUsage.cutoffYear;
  const organizations = useNhlOrganizations(
    stale ? null : data.seasonStartYear,
  );
  const projectedPlayers = useMemo(
    () =>
      indexProjectedNhlLineupGar(
        !stale && organizations.data
          ? buildProjectedNhlLineupGar(
              organizations.data,
              rate,
              usage,
              data.seasonStartYear + 1,
              "projected",
              goalieUsage,
              "war2",
            )
          : [],
      ),
    [stale, organizations.data, data.seasonStartYear],
  );
  return { data, organizations, projectedPlayers, stale };
}
export function useNhlProjectedTalentRankings() {
  const { data, organizations, projectedPlayers, stale } =
    useProjectedNhlPlayers();
  const reviewed = useNightlyTalent();
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState("all");
  const [page, setPage] = useState(0);
  const [ordering, setOrdering] = useState("gar");
  const currentByPlayer = useMemo(
    () => new Map(data.currentTalent?.observations.map((r) => [r.playerId, r])),
    [data.currentTalent],
  );
  const rows = useMemo(
    () =>
      data.players
        .map((player) => {
          const profile = player.nhlPlayerId
            ? profiles.get(player.nhlPlayerId)
            : undefined;
          const currentRow = currentTalentObservation(
            player,
            data.seasonStartYear,
            player.position === "G"
              ? undefined
              : currentByPlayer.get(player.id),
            reviewed,
          );
          const currentTalent =
            supportsNhlWar2(rate) &&
            data.seasonStartYear === rate.cutoffYear &&
            player.nhlPlayerId &&
            (!profile || profile.position === player.position)
              ? snapshotCurrentNhlTalent(
                  rate,
                  player.nhlPlayerId,
                  data.seasonStartYear + 1,
                  currentRow,
                  "war2",
                  reviewed,
                )
              : null;
          const published = player.fantasyValue;
          const fantasyValue =
            published != null &&
            String(published).trim() &&
            Number.isFinite(Number(published))
              ? Number(published)
              : null;
          const ratePrediction =
            !stale && player.nhlPlayerId
              ? predictNhlWar2(
                  rate,
                  player.nhlPlayerId,
                  data.seasonStartYear + 1,
                )
              : null;
          const forecast =
            ratePrediction?.position === player.position
              ? ratePrediction
              : null;
          const averagePrediction =
            data.seasonStartYear === average.cutoffYear && player.nhlPlayerId
              ? predictAverageNhlTalent(
                  average,
                  player.nhlPlayerId,
                  data.seasonStartYear + 1,
                )
              : null;
          const value =
            averagePrediction?.position === player.position
              ? averagePrediction
              : null;
          const outputPrediction =
            annual.cutoffYear === data.seasonStartYear && player.nhlPlayerId
              ? predictNhlContractTalent(annual, {
                  nhlPlayerId: player.nhlPlayerId,
                  targetYear: data.seasonStartYear + 1,
                })
              : null;
          const expected =
            outputPrediction?.position === player.position
              ? outputPrediction
              : null;
          const last = profile?.observations.at(-1);
          const lineup = player.nhlPlayerId
            ? projectedPlayers.get(player.nhlPlayerId)
            : null;
          const projected =
            lineup?.position === player.position ? lineup : null;
          const projectedWAR = nhlWar(projected?.gar);
          return {
            ...player,
            currentTalent,
            reviewedThrough:
              currentTalent?.sourceFetchedAt === reviewed.sourceFetchedAt
                ? reviewed.through
                : null,
            fantasyValue,
            sortValue:
              ordering === "current"
                ? currentTalent?.ratePer60
                : ordering === "fantasy"
                  ? fantasyValue
                  : ordering === "average"
                    ? value?.standardSeasonGoalsAboveAverage
                    : projectedWAR,
            forecast,
            value,
            projected,
            displayTeams:
              ordering === "gar" && projected
                ? [projected.teamAbbr]
                : player.nhlTeam,
            evidence: ordering === "gar" ? forecast : value,
            expected,
            projectedWAR,
            recordedWAR:
              last && profile
                ? historicalSeasonWar(
                    last.year - 1,
                    profile.position,
                    last.minutes,
                    last.gar,
                  )
                : null,
            last,
          };
        })
        .sort(
          (a, b) =>
            (ordering === "current"
              ? a.position.localeCompare(b.position)
              : 0) ||
            (b.sortValue ?? -Infinity) - (a.sortValue ?? -Infinity) ||
            a.playerName.localeCompare(b.playerName),
        )
        .filter(
          (player) =>
            (position === "all" || player.position === position) &&
            `${player.playerName} ${player.displayTeams.join(" ")}`
              .toLowerCase()
              .includes(search.trim().toLowerCase()),
        ),
    [
      data.players,
      currentByPlayer,
      reviewed,
      data.seasonStartYear,
      search,
      position,
      ordering,
      projectedPlayers,
      stale,
    ],
  );
  const pages = Math.max(1, Math.ceil(rows.length / 50)),
    currentPage = Math.min(page, pages - 1);
  return {
    ...data,
    isLoading:
      data.isLoading || (ordering === "gar" && organizations.isLoading),
    stale:
      ordering === "fantasy"
        ? false
        : ordering === "current"
          ? !supportsNhlWar2(rate) || data.seasonStartYear !== rate.cutoffYear
          : ordering === "average"
            ? data.seasonStartYear !== average.cutoffYear
            : stale,
    organizationError: ordering === "gar" ? organizations.error : null,
    retryOrganizations: organizations.retry,
    cutoffYear: rate.cutoffYear,
    rows: rows.slice(currentPage * 50, (currentPage + 1) * 50),
    total: rows.length,
    page: currentPage,
    pages,
    search,
    position,
    ordering,
    standardWorkloads: average.standardWorkloads,
    setPage,
    changeSearch: (value: string) => {
      setSearch(value);
      setPage(0);
    },
    changePosition: (value: string) => {
      setPosition(value);
      setPage(0);
    },
    changeOrdering: (value: string) => {
      setOrdering(
        ["average", "current", "fantasy"].includes(value) ? value : "gar",
      );
      setPage(0);
    },
  };
}
