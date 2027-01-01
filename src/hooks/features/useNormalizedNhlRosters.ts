"use client";
import { nhlSeasonStartYear } from "@gshl-utils/core/league-day";
import { useMemo, useState } from "react";
import { useNhlRosterAnalytics } from "../main/useNhlRosterAnalytics";
import { useNhlOrganizations } from "../main/useNhlOrganizations";
import {
  useFinishedHockeySeasons,
  useHockeyRatings,
} from "../main/useHockeyRatings";
import { buildNormalizedNhlRosters } from "../../lib/utils/domain/normalized-nhl-rosters";
import { FINISHED_HOCKEY_SEASONS } from "../../lib/utils/domain/hockey-ratings";
import {
  buildHockeyLineups,
  buildHockeySeasonTeams,
  talentRatings,
} from "../../lib/utils/domain/hockey-value";
import usageJson from "../../lib/data/nhl-lineup-usage.json";
import goalieUsageJson from "../../lib/data/nhl-goalie-usage.json";
import { parseNhlGoalieUsageArtifact } from "../../lib/utils/domain/nhl-goalie-usage";
import { parseNhlLineupUsageArtifact } from "../../lib/utils/domain/nhl-lineup-usage";
const usage = parseNhlLineupUsageArtifact(usageJson);
const goalieUsage = parseNhlGoalieUsageArtifact(goalieUsageJson);
const firstRatedYear = Math.min(...FINISHED_HOCKEY_SEASONS) - 1;

export function useNormalizedNhlRosters() {
  const [seasonStartYear, setSeasonStartYear] = useState(() =>
    nhlSeasonStartYear(),
  );
  const [search, setSearch] = useState("");
  const [usageBasis, setUsageBasis] = useState<"projected" | "standard">(
    "standard",
  );
  const data = useNhlRosterAnalytics(seasonStartYear);
  const mode =
    seasonStartYear > data.currentYear
      ? "future"
      : seasonStartYear < data.currentYear
        ? "historical"
        : "current";
  const ratings = useHockeyRatings();
  const finished = useFinishedHockeySeasons(mode === "historical");
  const organizations = useNhlOrganizations(
    seasonStartYear === data.currentYear ? seasonStartYear : null,
  );
  const organizationTeams = useMemo(() => {
    const ids = new Map(
      data.players
        .filter((p) => p.nhlPlayerId)
        .map((p) => [p.nhlPlayerId, p.id]),
    );
    return (organizations.data?.teams ?? []).map((team) => ({
      id:
        data.teams?.find((t) => t.abbr === team.abbr)?.id ?? `nhl:${team.abbr}`,
      name: team.name,
      abbr: team.abbr,
      selectionPolicy: "nhl-first" as const,
      roster: team.roster.map((player) => ({
        ...player,
        id: ids.get(player.nhlPlayerId) ?? `nhl:${player.nhlPlayerId}`,
      })),
    }));
  }, [organizations.data, data.players, data.teams]);
  const teams = useMemo(() => {
    const caps: Record<number, number> = { ...data.caps?.defaults };
    for (const row of data.caps?.overrides ?? [])
      caps[row.seasonStartYear] = row.salaryCap;
    return buildNormalizedNhlRosters(
      data.teams ?? [],
      data.players,
      seasonStartYear,
      caps,
      mode,
    );
  }, [data.caps, data.teams, data.players, mode, seasonStartYear]);
  const talents = useMemo(() => talentRatings(ratings.data), [ratings.data]);
  // Last season's ratings must not stand in for a new one.
  const ready =
    ratings.data?.season === seasonStartYear + 1 &&
    talents.size > 0 &&
    (usageBasis === "standard" ||
      (usage.cutoffYear === seasonStartYear &&
        goalieUsage.cutoffYear === seasonStartYear));
  const talentTeams = useMemo(() => {
    if (mode === "historical")
      return finished.data
        ? buildHockeySeasonTeams(teams, finished.data, seasonStartYear)
        : [];
    if (mode === "future" || !organizations.data || !ready) return [];
    return buildHockeyLineups(
      organizations.data,
      talents,
      usage,
      goalieUsage,
      seasonStartYear + 1,
      usageBasis,
    ).map((team) => ({
      ...team,
      id: organizationTeams.find((t) => t.abbr === team.abbr)?.id ?? team.id,
    }));
  }, [
    mode,
    finished.data,
    teams,
    seasonStartYear,
    organizations.data,
    organizationTeams,
    ready,
    talents,
    usageBasis,
  ]);
  const term = search.trim().toLowerCase();
  const matches = (
    team: { name: string; abbr: string },
    people: readonly { playerName: string }[],
  ) =>
    `${team.name} ${team.abbr}`.toLowerCase().includes(term) ||
    people.some((player) => player.playerName.toLowerCase().includes(term));
  return {
    currentYear: data.currentYear,
    latestHistoricalYear: data.seasons
      ?.filter((s) => s.seasonStartYear < data.currentYear)
      .at(-1)?.seasonStartYear,
    seasonStartYear,
    setSeasonStartYear,
    mode,
    seasons: [
      ...new Set([
        ...(data.seasons ?? [])
          .map((row) => row.seasonStartYear)
          .filter((year) => year < data.currentYear),
        ...Array.from({ length: 6 }, (_, index) => data.currentYear + index),
      ]),
    ].sort((a, b) => a - b),
    search,
    setSearch,
    isLoading:
      data.isLoading ||
      (mode === "current" && (organizations.isLoading || ratings.isLoading)) ||
      (mode === "historical" && finished.isLoading),
    organizationError: organizations.error,
    retryOrganizations: organizations.retry,
    loaded: data.players.length,
    usageBasis,
    setUsageBasis,
    talentTeams: talentTeams.filter((team) =>
      matches(team, [
        ...team.selected,
        ...team.outsideDepth,
        ...team.unallocated,
      ]),
    ),
    ratingsFailed:
      mode === "historical"
        ? finished.failed
        : mode === "current" && Boolean(ratings.error) && !ratings.data,
    retryRatings: mode === "historical" ? finished.retry : ratings.retry,
    talentUnavailable:
      mode === "historical"
        ? seasonStartYear < firstRatedYear
        : mode === "current" && !ready,
    firstRatedYear,
    teams: teams.filter((team) => matches(team, team.roster)),
    teamCount: teams.filter((team) => team.id !== "unassigned").length,
    playerCount: teams.reduce((sum, team) => sum + team.roster.length, 0),
    calculatedPlayers: teams.reduce(
      (sum, team) => sum + team.calculatedPlayers,
      0,
    ),
    unassignedPlayers:
      teams.find((team) => team.id === "unassigned")?.roster.length ?? 0,
  };
}
