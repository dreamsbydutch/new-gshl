"use client";
import { isOwnerAward } from "@gshl-lib/config/awards";
import { useMemo } from "react";
import { useOwnerSeasonStats } from "@gshl-hooks/main/useTeam";
import { leagueDay } from "@gshl-utils/core/league-day";
import { useTeamAwards } from "../main/useTeamAward";
import { useTeamHistorySummary } from "../main/useTeamHistory";
import type {
  AwardsList as AwardKey,
  TeamHistoryScopeProps,
  Season,
} from "@gshl-types";
import {
  AwardsList,
  getOwnerTeamIds,
  calculateStandingsPoints,
} from "@gshl-utils";
import { usesLegacyTieRules } from "@gshl-utils/domain/season";
import {
  seasonMilestones,
  ownerHistoryScope,
  indexPlayoffs,
  postseason,
} from "@gshl-utils/features/team-history";

export function useOwnerHistoryScope({
  allTeams,
  currentTeam,
  seasons,
}: TeamHistoryScopeProps) {
  const today = leagueDay();
  return useMemo(
    () => ({
      ...ownerHistoryScope(allTeams, seasons, currentTeam.ownerId, today),
      today,
    }),
    [allTeams, seasons, currentTeam.ownerId, today],
  );
}

export function useOwnerSeasons(
  props: TeamHistoryScopeProps,
  includePlayoffs = true,
) {
  const { currentTeam } = props;
  const { teams: ownerTeams, seasonById, today } = useOwnerHistoryScope(props);
  const { data, isLoading: historyLoading } = useTeamHistorySummary({
    ownerId: currentTeam.ownerId,
    enabled: includePlayoffs,
  });
  const playoffsByTeam = useMemo(() => indexPlayoffs(data), [data]);
  const { data: seasonStats, isLoading } = useOwnerSeasonStats(ownerTeams);
  const { data: awards = [], isLoading: awardsLoading } = useTeamAwards({
    enabled: includePlayoffs && Boolean(currentTeam.ownerId),
  });
  const rows = useMemo(() => {
    const ownerTeamIds = getOwnerTeamIds(ownerTeams, currentTeam);
    const awardsBySeasonId = new Map<string, AwardKey[]>();
    for (const award of awards) {
      if (!isOwnerAward(award, currentTeam.ownerId, ownerTeamIds)) continue;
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
                playoffsByTeam,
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
    currentTeam,
    seasonStats,
    seasonById,
    playoffsByTeam,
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
