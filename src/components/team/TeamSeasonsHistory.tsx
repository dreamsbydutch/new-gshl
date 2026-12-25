"use client";

import Image from "next/image";
import Link from "next/link";
import { useOwnerSeasons } from "@gshl-hooks/features/useOwnerSeasons";
import type { GSHLTeam, Season } from "@gshl-types";
import { formatRank, formatOwnerName } from "@gshl-utils";
import { TableViewport } from "@gshl-ui";

export function TeamSeasonsHistory({
  currentTeam,
  allTeams,
  seasons,
}: {
  currentTeam: GSHLTeam;
  allTeams: GSHLTeam[];
  seasons: Season[];
}) {
  const { rows, totals, isLoading } = useOwnerSeasons(
    currentTeam,
    allTeams,
    seasons,
  );
  if (isLoading) {
    return <p className="py-3 text-xs text-slate-500">Loading seasons...</p>;
  }

  return (
    <section className="mx-auto w-full max-w-5xl">
      <h2 className="mb-3 text-base font-semibold">
        {formatOwnerName(currentTeam)} &middot; Season history
      </h2>
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-slate-500">
          No recorded seasons found for this owner.
        </p>
      ) : (
        <>
          <dl className="mb-4 grid grid-cols-2 gap-y-3 border-y py-3 sm:grid-cols-4">
            {[
              ["Seasons", rows.length],
              ["Regular season", [totals.w, totals.l, totals.t].join("-")],
              ["Playoff berths", totals.runs],
              ["GSHL Cups", totals.cups],
            ].map(([label, value]) => (
              <div key={label} className="border-l px-2 first:border-0">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <TableViewport
            ariaLabel="Season standings and postseason results"
            scrollHint="Scroll for playoff results"
          >
            <table className="w-full whitespace-nowrap text-center text-xs tabular-nums [&_td]:px-2 [&_th]:px-2 [&_th]:py-2">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th colSpan={2}>Season</th>
                  <th colSpan={8} className="border-x">
                    Regular season
                  </th>
                  <th>Postseason</th>
                </tr>
                <tr className="border-y bg-slate-50">
                  {[
                    "Year",
                    "Team",
                    "GP",
                    "W",
                    "L",
                    "T",
                    "Pts",
                    "Conf.",
                    "League",
                    "Power",
                    "Playoff results",
                  ].map((h, i) => (
                    <th
                      key={h}
                      scope="col"
                      className={i === 0 ? "sticky left-0 bg-slate-50" : ""}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(
                  ({ team, season, stats, gp, w, l, t, points, playoffs }) => (
                    <tr
                      key={team.id}
                      className={
                        playoffs?.champion
                          ? "bg-amber-50"
                          : "even:bg-slate-50 hover:bg-slate-100"
                      }
                    >
                      <th
                        scope="row"
                        className="sticky left-0 border-r bg-white"
                      >
                        <Link
                          className="underline underline-offset-2"
                          href={`/standings?view=overall&season=${encodeURIComponent(season.id)}`}
                        >
                          {season.name}
                        </Link>
                      </th>
                      <td>
                        <div className="flex items-center gap-2 py-2">
                          {team.logoUrl && (
                            <Image
                              src={team.logoUrl}
                              alt=""
                              width={24}
                              height={24}
                              className="size-6 object-contain"
                            />
                          )}
                          {team.name}
                        </div>
                      </td>
                      {[gp, w, l, t, points].map((value, i) => (
                        <td key={i} className={i === 4 ? "font-semibold" : ""}>
                          {gp ? value : "-"}
                        </td>
                      ))}
                      <td>
                        {team.confAbbr}{" "}
                        {gp && stats?.conferenceRk
                          ? formatRank(stats.conferenceRk)
                          : "-"}
                      </td>
                      <td>
                        {gp && stats?.overallRk
                          ? formatRank(stats.overallRk)
                          : "-"}
                      </td>
                      <td>
                        {gp && stats?.powerRk ? formatRank(stats.powerRk) : "-"}
                      </td>
                      <td className="border-l py-1 text-left">
                        <strong>{playoffs?.label ?? "-"}</strong>
                        {playoffs?.rounds.map((round) => (
                          <div key={round.id} className="text-slate-600">
                            {round.name} &middot;{" "}
                            <span className="font-semibold">
                              {round.result} {round.scoreText}
                            </span>
                            {round.opponent && " vs " + round.opponent}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
              <tfoot className="border-t-2 bg-slate-100 font-semibold">
                <tr>
                  <th colSpan={2}>Career</th>
                  {[totals.gp, totals.w, totals.l, totals.t, totals.points].map(
                    (value, i) => (
                      <td key={i}>{value}</td>
                    ),
                  )}
                  <td colSpan={3} />
                  <td>{totals.cups} Cups</td>
                </tr>
              </tfoot>
            </table>
          </TableViewport>
          <p className="mt-2 text-xs text-slate-500">
            Select a season for standings. Points follow each season&apos;s
            rules. * Estimated from final standings where playoff games are
            unavailable. Cup wins include historical awards.
          </p>
        </>
      )}
    </section>
  );
}
