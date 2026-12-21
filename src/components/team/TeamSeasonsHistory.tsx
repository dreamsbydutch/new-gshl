"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { useTeamSeasonStats } from "@gshl-hooks";
import type { GSHLTeam, Season } from "@gshl-types";
import {
  calculateStandingsPoints,
  formatRank,
  formatStandingsRecord,
  getOwnerTeamIds,
} from "@gshl-utils";

export function TeamSeasonsHistory({
  currentTeam,
  allTeams,
  seasons,
}: {
  currentTeam: GSHLTeam;
  allTeams: GSHLTeam[];
  seasons: Season[];
}) {
  const { data: seasonStats = [], isLoading } = useTeamSeasonStats({
    seasonType: "RS",
    enabled: Boolean(currentTeam.ownerId),
  });

  const rows = useMemo(() => {
    const ownerTeamIds = getOwnerTeamIds(allTeams, currentTeam);
    const seasonById = new Map(seasons.map((season) => [season.id, season]));
    const statsByTeamId = new Map(
      seasonStats.map((row) => [String(row.gshlTeamId), row]),
    );

    return allTeams
      .filter((team) => ownerTeamIds.has(String(team.id)))
      .map((team) => {
        const season = seasonById.get(String(team.seasonId));
        const stats = statsByTeamId.get(String(team.id));
        return { team, season, stats };
      })
      .filter((entry): entry is typeof entry & { season: Season } =>
        Boolean(entry.season),
      )
      .sort((a, b) => b.season.year - a.season.year);
  }, [allTeams, currentTeam, seasonStats, seasons]);

  if (isLoading) {
    return <p className="py-3 text-xs text-slate-500">Loading seasons...</p>;
  }

  return (
    <section className="mx-auto w-full max-w-5xl">
      <h2 className="mb-3 text-base font-semibold">Seasons</h2>
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-slate-500">
          No recorded seasons found for this owner.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                <th className="px-3 py-2.5 text-left font-semibold">Season</th>
                <th className="px-3 py-2.5 text-left font-semibold">Team</th>
                <th className="px-2.5 py-2.5 text-center font-semibold">
                  Record
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold">PTS</th>
                <th className="px-2.5 py-2.5 text-center font-semibold">
                  Finish
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold">
                  Power
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ team, season, stats }) => {
                const record = stats
                  ? formatStandingsRecord(stats, season)
                  : "–";
                const points = stats
                  ? calculateStandingsPoints(stats, season)
                  : "–";
                const finish =
                  stats && stats.overallRk > 0
                    ? formatRank(stats.overallRk)
                    : "–";
                const power =
                  stats && stats.powerRk > 0 ? `#${stats.powerRk}` : "–";
                return (
                  <tr key={team.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums text-slate-900">
                      <Link
                        href={`/standings?view=overall&season=${encodeURIComponent(season.id)}`}
                        className="hover:underline"
                      >
                        {season.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {team.logoUrl ? (
                          <Image
                            src={team.logoUrl}
                            alt=""
                            width={24}
                            height={24}
                            className="h-6 w-6 shrink-0 object-contain"
                          />
                        ) : null}
                        <span className="truncate font-medium text-slate-800">
                          {team.name}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-center font-mono font-semibold tabular-nums text-slate-900">
                      {record}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-center font-mono font-semibold tabular-nums text-slate-900">
                      {points}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-center font-mono tabular-nums text-slate-700">
                      {finish}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-center font-mono tabular-nums text-slate-600">
                      {power}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
