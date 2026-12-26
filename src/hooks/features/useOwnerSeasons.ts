"use client";
import { useMemo } from "react";
import { useOwnerSeasonStats } from "@gshl-hooks/main/useTeam";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useTeamAwards } from "../main/useTeamAward";
import { useTeamHistorySummary } from "../main/useTeamHistory";
import type { AwardsList as AwardKey, GSHLTeam, Season } from "@gshl-types";
import {
  AwardsList,
  getOwnerTeamIds,
  calculateStandingsPoints,
} from "@gshl-utils";
import { usesLegacyTieRules } from "@gshl-utils/domain/season";
import {
  seasonMilestones,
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
  const today = leagueDay();
  const ownerTeamIds = useMemo(
    () => getOwnerTeamIds(allTeams, currentTeam),
    [allTeams, currentTeam],
  );
  const ownerTeams = useMemo(() => {
    const started = new Set(
      seasons
        .filter((s) => seasonHasStarted(s.startDate, today))
        .map((s) => s.id),
    );
    return allTeams.filter(
      (t) => ownerTeamIds.has(String(t.id)) && started.has(t.seasonId),
    );
  }, [allTeams, ownerTeamIds, seasons, today]);
  const { data: seasonStats, isLoading } = useOwnerSeasonStats(ownerTeams);
  const { data: awards = [], isLoading: awardsLoading } = useTeamAwards({
    enabled: includePlayoffs && Boolean(currentTeam.ownerId),
  });
  const rows = useMemo(() => {
    const seasonById = new Map(seasons.map((season) => [season.id, season]));
    const awardsBySeasonId = new Map<string, AwardKey[]>();
    for (const award of awards) {
      if (
        award.ownerId !== currentTeam.ownerId &&
        !ownerTeamIds.has(String(award.teamId ?? ""))
      )
        continue;
      const list = awardsBySeasonId.get(award.seasonId) ?? [];
      list.push(award.award);
      awardsBySeasonId.set(award.seasonId, list);
    }
    const statsByTeamId = new Map(
      seasonStats.map((row) => [String(row.gshlTeamId), row]),
    );

    return ownerTeams
      .map((team) => {
        const season = seasonById.get(String(team.seasonId));
        const stats = statsByTeamId.get(String(team.id));
        const w = Number(stats?.teamW ?? 0),
          l = Number(stats?.teamL ?? 0),
          t = usesLegacyTieRules(season) ? Number(stats?.teamT ?? 0) : 0;
        const gp = w + l + t;
        const keys = awardsBySeasonId.get(team.seasonId) ?? [];
        const playoffs =
          season && includePlayoffs
            ? postseason(
                team.id,
                data.matchups,
                data.teams,
                season,
                today,
                keys.includes(AwardsList.GSHL_CUP),
                gp ? stats : undefined,
              )
            : undefined;
        return {
          team,
          season,
          stats,
          w,
          l,
          t,
          gp,
          points: calculateStandingsPoints(stats, season),
          playoffs,
          milestones: seasonMilestones(keys, playoffs),
        };
      })
      .filter((entry): entry is typeof entry & { season: Season } =>
        Boolean(entry.season),
      )
      .sort((a, b) => b.season.year - a.season.year);
  }, [
    ownerTeams,
    ownerTeamIds,
    currentTeam.ownerId,
    seasonStats,
    seasons,
    data,
    awards,
    today,
    includePlayoffs,
  ]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, r) => ({
          gp: sum.gp + r.gp,
          w: sum.w + r.w,
          l: sum.l + r.l,
          t: sum.t + r.t,
          points: sum.points + r.points,
          cups: sum.cups + Number(Boolean(r.playoffs?.champion)),
        }),
        { gp: 0, w: 0, l: 0, t: 0, points: 0, cups: 0 },
      ),
    [rows],
  );
  return {
    rows,
    totals,
    isLoading: isLoading || historyLoading || awardsLoading,
  };
}
