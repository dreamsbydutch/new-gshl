"use client";

import Image from "next/image";
import Link from "next/link";
import { useOwnerSeasons } from "@gshl-hooks/features/useOwnerSeasons";
import type { GSHLTeam, Season } from "@gshl-types";
import { formatRank, formatOwnerName } from "@gshl-utils";
import { TableViewport } from "@gshl-ui";

const honors = {
  cup: {
    label: "Cup winner",
    code: "W",
    row: "bg-[#fbf7eb]",
    border: "border-[#c6a45b]",
  },
  final: {
    label: "Cup finalist",
    code: "F",
    row: "bg-[#eff5f9]",
    border: "border-[#82a9c3]",
  },
  president: {
    label: "Presidents\u2019 Trophy",
    code: "P",
    row: "bg-[#f5f2fa]",
    border: "border-[#a796c6]",
  },
  conference: {
    label: "Conference winner",
    code: "C",
    row: "bg-[#eff7f3]",
    border: "border-[#7aaf99]",
  },
};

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
                  ({
                    team,
                    season,
                    stats,
                    gp,
                    w,
                    l,
                    t,
                    points,
                    playoffs,
                    milestones,
                  }) => (
                    <tr
                      key={team.id}
                      className={
                        milestones[0]
                          ? honors[milestones[0]].row
                          : "bg-white even:bg-slate-50 hover:bg-slate-100"
                      }
                    >
                      <th
                        scope="row"
                        className="sticky left-0 border-r bg-inherit"
                      >
                        <Link
                          className="underline underline-offset-2"
                          href={`/standings?view=overall&season=${encodeURIComponent(season.id)}`}
                        >
                          {season.name}
                        </Link>
                        {milestones.length > 0 && (
                          <div className="mt-1 flex justify-center gap-1">
                            {milestones.map((key) => (
                              <span
                                key={key}
                                title={honors[key].label}
                                className={`w-4 rounded-[4px] border text-[10px] font-medium leading-[14px] text-slate-600 ${honors[key].border} ${honors[key].row}`}
                              >
                                <span aria-hidden="true">
                                  {honors[key].code}
                                </span>
                                <span className="sr-only">
                                  {honors[key].label}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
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
                        {playoffs?.rounds.length ? (
                          <ul
                            className="space-y-0.5"
                            aria-label={playoffs.label}
                          >
                            {playoffs.rounds.map((round) => (
                              <li
                                key={round.id}
                                className="flex items-center gap-2"
                                title={[
                                  round.name,
                                  round.opponent,
                                  round.result,
                                ]
                                  .filter(Boolean)
                                  .join(" - ")}
                              >
                                <abbr
                                  className="w-5 text-[11px] font-medium text-slate-500 no-underline"
                                  title={round.name}
                                >
                                  {round.code}
                                </abbr>
                                {round.logoUrl ? (
                                  <Image
                                    src={round.logoUrl}
                                    alt={round.opponent ?? "Opponent"}
                                    width={20}
                                    height={20}
                                    className="size-5 shrink-0 object-contain"
                                  />
                                ) : (
                                  <span className="text-xs">
                                    {round.opponent ?? "TBD"}
                                  </span>
                                )}
                                <span
                                  className={
                                    round.result === "Win"
                                      ? "font-bold"
                                      : "font-medium"
                                  }
                                >
                                  <span className="sr-only">
                                    {round.result}{" "}
                                  </span>
                                  {round.scoreText || "-"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : playoffs?.label === "DNP" ? (
                          <abbr
                            title="Did not qualify for the playoffs"
                            className="block text-center text-[10px] font-normal tracking-wider text-slate-400 no-underline"
                          >
                            DNP
                          </abbr>
                        ) : (
                          <strong>{playoffs?.label ?? "-"}</strong>
                        )}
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
          <ul
            aria-label="Season milestones"
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-gray-100 bg-gray-50/60 px-3 py-2.5 text-[11px] text-gray-600"
          >
            {Object.values(honors).map((h) => (
              <li key={h.code} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-[4px] border-2 ${h.border} ${h.row}`}
                />
                {h.label}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Select a season for standings. Points follow each season&apos;s
            rules. Qualified* and DNP use final standings when playoff games are
            unavailable. Cup wins include historical awards.
          </p>
        </>
      )}
    </section>
  );
}
