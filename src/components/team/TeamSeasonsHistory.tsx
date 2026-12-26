"use client";

import { useEffect, useState } from "react";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import {
  useSeasonCaptain,
  useCaptainEligibility,
} from "@gshl-hooks/features/useSeasonCaptain";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import Image from "next/image";
import Link from "next/link";
import { useOwnerSeasons } from "@gshl-hooks/features/useOwnerSeasons";
import type {
  Season,
  SeasonCaptainCandidate,
  SeasonCaptainProfile,
  TeamSeasonsHistoryProps,
} from "@gshl-types";
import { formatRank } from "@gshl-utils";
import { TableViewport } from "@gshl-ui";

const honors = {
  gshlCup: {
    label: "Cup winner",
    row: "bg-[#fbf7eb]",
    border: "border-[#c6a45b]",
  },
  final: {
    label: "Cup finalist",
    row: "bg-[#eff5f9]",
    border: "border-[#82a9c3]",
  },
  president: {
    label: "Presidents\u2019 Trophy",
    row: "bg-[#f5f2fa]",
    border: "border-[#a796c6]",
  },
  conference: {
    label: "Conference winner",
    row: "bg-[#eff7f3]",
    border: "border-[#7aaf99]",
  },
};

const rowStyles = {
  ...honors,
  sunview: honors.conference,
  hickory: honors.conference,
};

function FinalistMedal() {
  return (
    <svg
      role="img"
      aria-label="Cup finalist"
      viewBox="0 0 20 24"
      className="size-4"
    >
      <title>Cup finalist</title>
      <path fill="#475569" d="M1 1h6l6 10H7z" />
      <path fill="#64748b" d="M13 1h6l-6 10H7z" />
      <circle cx="10" cy="15" r="7.5" fill="#cbd5e1" stroke="#64748b" />
      <circle cx="10" cy="15" r="5.5" fill="#f1f5f9" stroke="#94a3b8" />
      <path
        d="M8 13a2 2 0 1 1 3.4 1.4L8 18h4"
        fill="none"
        stroke="#475569"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CaptainName({ captain }: { captain: SeasonCaptainProfile }) {
  const role =
    captain.role === "C"
      ? "NHL captain"
      : captain.role === "A"
        ? "NHL alternate captain"
        : undefined;
  return (
    <span title={role ? "GSHL selection · " + role : "GSHL selection"}>
      <PlayerProfileTrigger playerId={captain.id} name={captain.fullName}>
        {captain.fullName}
      </PlayerProfileTrigger>
    </span>
  );
}

// Check the next candidate only if a transaction rules out the leader,
// releasing rejected candidates' transaction subscriptions as we advance.
function CheckCaptain({
  teamId,
  seasonId,
  candidate,
  onReject,
}: {
  teamId: string;
  seasonId: string;
  candidate: SeasonCaptainCandidate;
  onReject: () => void;
}) {
  const { eligible, loading, failed } = useCaptainEligibility(
    teamId,
    seasonId,
    candidate,
  );
  useEffect(() => {
    if (!loading && !failed && !eligible) onReject();
  }, [eligible, failed, loading, onReject]);
  if (loading) return "…";
  if (failed) return "—";
  return eligible ? <CaptainName captain={candidate} /> : "…";
}

function SeasonCaptain({ teamId, season }: { teamId: string; season: Season }) {
  const { captain, candidates, loading } = useSeasonCaptain(teamId, season);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
  }, [candidates, teamId, season.id]);
  if (captain) return <CaptainName captain={captain} />;
  if (loading) return "…";
  const candidate = candidates[index];
  return candidate ? (
    <CheckCaptain
      key={candidate.id}
      teamId={teamId}
      seasonId={season.id}
      candidate={candidate}
      onReject={() => setIndex((current) => current + 1)}
    />
  ) : (
    "—"
  );
}

export function TeamSeasonsHistory({
  currentTeam,
  allTeams,
  seasons,
}: TeamSeasonsHistoryProps) {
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
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-slate-500">
          No recorded seasons found for this owner.
        </p>
      ) : (
        <>
          <TableViewport
            ariaLabel="Season standings, postseason results and captains"
            scrollHint="Scroll for playoff results and captain"
          >
            <table className="w-full whitespace-nowrap text-center text-xs tabular-nums [&_td]:px-2 [&_th]:px-2 [&_th]:py-2">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th colSpan={2}>Season</th>
                  <th colSpan={8} className="border-x">
                    Regular season
                  </th>
                  <th>Postseason</th>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="border-l"
                    title="Returning captains have priority. Preseason talent, NHL leadership, draft round, salary and tenure also count."
                  >
                    Captain
                  </th>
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
                          ? rowStyles[milestones[0]].row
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
                            {milestones.map((key) => {
                              if (key === "final")
                                return <FinalistMedal key={key} />;
                              const trophy = AWARD_CATALOG_BY_KEY.get(key);
                              return trophy?.imageUrl ? (
                                <Image
                                  key={key}
                                  src={trophy.imageUrl}
                                  alt={trophy.fullName}
                                  title={trophy.fullName}
                                  width={16}
                                  height={16}
                                  className="size-4 object-contain"
                                />
                              ) : null;
                            })}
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
                        {[
                          team.confAbbr,
                          gp && stats?.conferenceRk
                            ? formatRank(stats.conferenceRk)
                            : "-",
                        ]
                          .filter(Boolean)
                          .join(" ")}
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
                      <td className="border-l">
                        <SeasonCaptain teamId={team.id} season={season} />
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
                  <td>
                    {totals.cups} {totals.cups === 1 ? "Cup" : "Cups"}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </TableViewport>
          <ul
            aria-label="Season milestones"
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-gray-100 bg-gray-50/60 px-3 py-2.5 text-[11px] text-gray-600"
          >
            {Object.values(honors).map((h) => (
              <li key={h.label} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-[4px] border-2 ${h.border} ${h.row}`}
                />
                {h.label}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
