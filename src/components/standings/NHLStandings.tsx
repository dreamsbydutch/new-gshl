"use client";

import { useNHLStandingsData } from "@gshl-hooks/features/useNHLStandingsData";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { StandingsSkeleton } from "@gshl-skeletons";
import { TableViewport } from "@gshl-components/ui/TableViewport";
import {
  NHL_DIVISION_ORDER,
  getNHLPlayoffTeams,
} from "@gshl-utils/features/nhl";
import Image from "next/image";
import { buildNHLPlayoffBracket } from "@gshl-utils/features/nhl";

import { NHLPlayoffResults } from "./NHLPlayoffResults";

export function NHLStandings() {
  const { data, isLoading, error, retry, rosterCounts } = useNHLStandingsData();
  if (isLoading) return <StandingsSkeleton />;
  const divisions = [
    ...new Set(data?.standings.map((team) => team.divisionName) ?? []),
  ].sort((a, b) => {
    const order = (name: string) => {
      const index = NHL_DIVISION_ORDER.findIndex(
        (division) => division === name,
      );
      return index === -1 ? 4 : index;
    };
    return order(a) - order(b);
  });
  const playoffTeams = getNHLPlayoffTeams(data);
  const bracket = buildNHLPlayoffBracket(data?.standings ?? []);
  return (
    <div className="mx-auto max-w-screen-2xl space-y-6 px-3 py-6">
      {data?.isPreseason && (
        <p className="text-center text-xs text-gray-500">
          Preseason · Regular-season totals start at zero.
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm">
          {error}{" "}
          <button className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      {data && !data.standings.length && (
        <p className="text-center text-sm text-gray-500">
          NHL standings are not available yet.
        </p>
      )}
      <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {divisions.map((division) => {
          const teams = data!.standings
            .filter((team) => team.divisionName === division)
            .sort((a, b) => a.divisionSequence - b.divisionSequence);
          return (
            <section
              key={division}
              className="min-w-0 overflow-hidden rounded-lg border bg-white"
            >
              <h3 className="bg-gray-100 px-4 py-3 font-bold">
                {division}{" "}
                {teams[0]?.conferenceName && (
                  <span className="text-xs font-normal text-gray-500">
                    &middot; {teams[0].conferenceName}
                  </span>
                )}
              </h3>
              <TableViewport
                ariaLabel={`${division} NHL standings`}
                className="w-full [&_table]:!w-full"
                viewportClassName="rounded-none border-0"
              >
                <table className="w-full text-right text-sm tabular-nums max-sm:text-xs max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
                  <caption className="sr-only">
                    {division} NHL standings. OT means overtime and shootout
                    losses. RP counts all currently rostered GSHL players,
                    including bench and injured players.
                  </caption>
                  <thead className="text-xs text-gray-500">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left">
                        Team
                      </th>
                      {["GP", "Record", "PTS", "+/−"].map((label) => (
                        <th
                          data-stat-group={label === "GP" ? "usage" : "record"}
                          scope="col"
                          className="px-2 py-2"
                          key={label}
                        >
                          {label}
                        </th>
                      ))}
                      <th scope="col" className="px-2 py-2">
                        RP
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((team) => (
                      <tr
                        key={team.teamAbbrev.default}
                        className={`border-t ${playoffTeams.has(team.teamAbbrev.default) ? "bg-slate-100" : ""}`}
                      >
                        <th
                          scope="row"
                          className="whitespace-nowrap px-3 py-3 text-left font-normal"
                        >
                          <span className="inline-flex items-center gap-1 sm:gap-2">
                            <span className="w-3 text-gray-400">
                              {data?.isPreseason ? "–" : team.divisionSequence}
                            </span>
                            <NHLLogo
                              team={{
                                name: team.teamAbbrev.default,
                                logoUrl: "",
                              }}
                              size={24}
                              className="!mx-0 shrink-0"
                            />
                            <span
                              className="sm:hidden"
                              title={team.teamName.default}
                            >
                              {team.teamAbbrev.default}
                            </span>
                            <span className="hidden sm:inline">
                              {team.teamName.default}
                            </span>
                            {playoffTeams.has(team.teamAbbrev.default) && (
                              <span className="sr-only">
                                , in playoff position
                              </span>
                            )}
                          </span>
                        </th>
                        <td data-stat-group="usage" className="px-2">
                          {team.gamesPlayed}
                        </td>
                        <td
                          data-stat-group="record"
                          className="px-2 font-semibold text-gray-950"
                        >
                          {team.wins}–{team.losses}–{team.otLosses}
                        </td>
                        <td
                          data-stat-group="record"
                          className="px-2 font-bold text-gray-950"
                        >
                          {team.points}
                        </td>
                        <td data-stat-group="record" className="px-2">
                          {team.goalDifferential > 0 ? "+" : ""}
                          {team.goalDifferential}
                        </td>
                        <td className="px-2">
                          {rosterCounts === undefined ? (
                            <span aria-label="Loading GSHL player count">
                              —
                            </span>
                          ) : (
                            (rosterCounts[team.teamAbbrev.default] ?? 0)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableViewport>
            </section>
          );
        })}
      </div>
      {data && (
        <section
          aria-label={
            data.playoffBracket === undefined
              ? "Projected NHL playoff bracket"
              : "NHL playoff bracket"
          }
          className="mx-auto max-w-5xl rounded-xl border bg-slate-50 p-4 sm:p-6"
        >
          {data.playoffBracket !== undefined ? (
            <NHLPlayoffResults data={data} />
          ) : data.isPreseason ||
            bracket.some((side) => side.groups.length !== 2) ? (
            <p className="mt-4 text-center text-sm text-slate-500">
              Waiting for playoff seeds.
            </p>
          ) : (
            <div className="grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              {bracket.map(({ conference, groups }) => (
                <section
                  key={conference}
                  aria-label={conference + " Conference"}
                  className={
                    conference === "Western"
                      ? "row-start-3 md:col-start-3 md:row-start-1"
                      : ""
                  }
                >
                  <div
                    className={`relative grid auto-rows-fr gap-4 md:before:absolute md:before:inset-y-[calc(25%-0.25rem)] md:before:border-slate-300 md:after:absolute md:after:top-1/2 md:after:w-2 md:after:border-t ${conference === "Western" ? "md:before:-left-3 md:before:border-l md:after:-left-5" : "md:before:-right-3 md:before:border-r md:after:-right-5"}`}
                  >
                    {groups.map(({ division, matchups }) => (
                      <section
                        key={division}
                        aria-label={division + " Division"}
                        className={`relative flex items-center gap-2 rounded-lg border bg-white p-2 sm:p-3 md:after:absolute md:after:top-1/2 md:after:w-3 md:after:border-t md:after:border-slate-300 ${conference === "Western" ? "md:after:right-full" : "md:after:left-full"}`}
                      >
                        <Image
                          alt=""
                          width={64}
                          height={44}
                          src={`/nhl-divisions/${division.toLowerCase()}.png`}
                          className={`h-auto w-12 shrink-0 lg:w-16 ${conference === "Western" ? "" : "order-last"}`}
                        />
                        <div
                          className={`grid min-w-0 flex-1 gap-2 border-slate-300 ${conference === "Western" ? "border-l-2 pl-3" : "border-r-2 pr-3"}`}
                        >
                          {matchups.map((pair) => (
                            <div
                              key={pair[0].teamAbbrev.default}
                              className={`relative divide-y rounded-lg border bg-white after:absolute after:top-1/2 after:w-3 after:border-t ${conference === "Western" ? "after:right-full" : "after:left-full"}`}
                            >
                              {pair.map((team) => (
                                <div
                                  key={team.teamAbbrev.default}
                                  className="flex items-center gap-2 px-2 py-1.5 text-sm"
                                >
                                  <span className="w-7 shrink-0 text-center text-xs tabular-nums text-slate-500">
                                    {team.divisionSequence <= 3
                                      ? team.divisionSequence
                                      : `WC${team.wildcardSequence}`}
                                  </span>
                                  <NHLLogo
                                    team={{
                                      name: team.teamAbbrev.default,
                                      logoUrl: "",
                                    }}
                                    size={24}
                                    className="!mx-0"
                                  />
                                  {team.teamName.default}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </section>
              ))}
              <Image
                src="/awards/gshl-cup-transparent.png"
                alt="Stanley Cup"
                width={96}
                height={128}
                className="row-start-2 mx-auto h-24 w-16 object-contain md:col-start-2 md:row-start-1 lg:h-32 lg:w-24"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
