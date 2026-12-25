"use client";
import { useMemo } from "react";
import { leagueDay } from "@gshl-utils/core/league-day";
import {
  useTeamAwards,
  useTeamSeasonStats,
  useTeamHistorySummary,
} from "@gshl-hooks";
import type { GSHLTeam, Season } from "@gshl-types";
import {
  AwardsList,
  getOwnerTeamIds,
  calculateStandingsPoints,
} from "@gshl-utils";
import { usesLegacyTieRules } from "@gshl-utils/domain/season";
import {
  seasonHasStarted,
  postseason,
} from "@gshl-utils/features/team-history";

export function useOwnerSeasons(
  currentTeam: GSHLTeam,
  allTeams: GSHLTeam[],
  seasons: Season[],
  includePlayoffs = true,
) {
  const { data, isLoading: historyLoading } = useTeamHistorySummary({
    ownerId: currentTeam.ownerId,
    enabled: includePlayoffs,
  });
  const { data: seasonStats = [], isLoading } = useTeamSeasonStats({
    seasonType: "RS",
    enabled: Boolean(currentTeam.ownerId),
  });

  const today = leagueDay();
  const { data: awards = [], isLoading: awardsLoading } = useTeamAwards({
    enabled: includePlayoffs && Boolean(currentTeam.ownerId),
  });
  const rows = useMemo(() => {
    const ownerTeamIds = getOwnerTeamIds(allTeams, currentTeam);
    const seasonById = new Map(
      seasons
        .filter((s) => seasonHasStarted(s.startDate, today))
        .map((season) => [season.id, season]),
    );
    const cups = new Set(
      awards
        .filter(
          (a) =>
            a.award === AwardsList.GSHL_CUP &&
            (a.ownerId === currentTeam.ownerId ||
              ownerTeamIds.has(a.teamId ?? "")),
        )
        .map((a) => a.seasonId),
    );
    const statsByTeamId = new Map(
      seasonStats.map((row) => [String(row.gshlTeamId), row]),
    );

    return allTeams
      .filter((team) => ownerTeamIds.has(String(team.id)))
      .map((team) => {
        const season = seasonById.get(String(team.seasonId));
        const stats = statsByTeamId.get(String(team.id));
        const w = Number(stats?.teamW ?? 0),
          l = Number(stats?.teamL ?? 0),
          t = usesLegacyTieRules(season) ? Number(stats?.teamT ?? 0) : 0;
        const gp = w + l + t;
        return {
          team,
          season,
          stats,
          w,
          l,
          t,
          gp,
          points: calculateStandingsPoints(stats, season),
          playoffs:
            season && includePlayoffs
              ? postseason(
                  team.id,
                  data.matchups,
                  data.teams,
                  season,
                  today,
                  cups.has(season.id),
                  gp ? stats : undefined,
                )
              : undefined,
        };
      })
      .filter((entry): entry is typeof entry & { season: Season } =>
        Boolean(entry.season),
      )
      .sort((a, b) => b.season.year - a.season.year);
  }, [
    allTeams,
    currentTeam,
    seasonStats,
    seasons,
    data,
    awards,
    today,
    includePlayoffs,
  ]);

  const totals = rows.reduce(
    (sum, r) => ({
      gp: sum.gp + r.gp,
      w: sum.w + r.w,
      l: sum.l + r.l,
      t: sum.t + r.t,
      points: sum.points + r.points,
      cups: sum.cups + Number(!!r.playoffs?.champion),
      runs: sum.runs + Number(!!r.playoffs?.qualified),
    }),
    { gp: 0, w: 0, l: 0, t: 0, points: 0, cups: 0, runs: 0 },
  );
  return {
    rows,
    totals,
    isLoading: isLoading || historyLoading || awardsLoading,
  };
}
