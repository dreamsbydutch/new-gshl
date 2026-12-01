"use client";

import { useNHLStandingsData } from "@gshl-hooks/features/useNHLStandingsData";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { StandingsSkeleton } from "@gshl-skeletons";
import { NHL_DIVISION_ORDER } from "@gshl-utils/features/nhl";
import Image from "next/image";
import { Trophy } from "lucide-react";
import { buildNHLPlayoffBracket } from "@gshl-utils/features/nhl";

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
      <div className="mx-auto grid w-fit max-w-full items-start gap-6 lg:grid-cols-2">
        {divisions.map((division) => {
          const teams = data!.standings
            .filter((team) => team.divisionName === division)
            .sort((a, b) => a.divisionSequence - b.divisionSequence);
          return (
            <section
              key={division}
              className="mx-auto w-fit max-w-full overflow-hidden rounded-lg border bg-white"
            >
              <h3 className="bg-gray-100 px-4 py-3 font-bold">
                {division}{" "}
                <span className="text-xs font-normal text-gray-500">
                  · {teams[0]?.conferenceName}
                </span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-max text-right text-sm tabular-nums">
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
                        <th scope="col" className="px-2 py-2" key={label}>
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
                      <tr key={team.teamAbbrev.default} className="border-t">
                        <th
                          scope="row"
                          className="whitespace-nowrap px-3 py-3 text-left font-normal"
                        >
                          <span className="inline-flex items-center gap-2">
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
                          </span>
                        </th>
                        <td className="px-2">{team.gamesPlayed}</td>
                        <td className="px-2 font-semibold text-gray-950">
                          {team.wins}–{team.losses}–{team.otLosses}
                        </td>
                        <td className="px-2 font-bold text-gray-950">
                          {team.points}
                        </td>
                        <td className="px-2">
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
              </div>
            </section>
          );
        })}
      </div>
      {data && (
        <section className="mx-auto max-w-5xl rounded-xl border bg-slate-50 p-4 sm:p-6">
          <h2 className="text-center font-oswald text-2xl">
            Projected NHL playoff bracket
          </h2>
          {data.isPreseason ||
          bracket.some((side) => side.groups.length !== 2) ? (
            <p className="mt-4 text-center text-sm text-slate-500">
              Waiting for playoff seeds.
            </p>
          ) : (
            <div className="mt-5 grid items-center gap-5 md:grid-cols-[1fr_auto_1fr]">
              {bracket.map(({ conference, groups }) => (
                <section
                  key={conference}
                  className={
                    conference === "Western"
                      ? "md:col-start-3 md:row-start-1"
                      : ""
                  }
                >
                  <h3 className="text-center font-oswald text-xl">
                    {conference} Conference
                  </h3>
                  <div
                    className={`relative mt-4 grid auto-rows-fr gap-4 md:before:absolute md:before:inset-y-[calc(25%-0.25rem)] md:before:border-slate-300 md:after:absolute md:after:top-1/2 md:after:w-2 md:after:border-t ${conference === "Western" ? "md:before:-left-3 md:before:border-l md:after:-left-5" : "md:before:-right-3 md:before:border-r md:after:-right-5"}`}
                  >
                    {groups.map(({ division, matchups }) => (
                      <section
                        key={division}
                        className={`relative rounded-lg border bg-white p-3 md:after:absolute md:after:top-1/2 md:after:w-3 md:after:border-t md:after:border-slate-300 ${conference === "Western" ? "md:after:right-full" : "md:after:left-full"}`}
                      >
                        <h4 className="mb-2 flex items-center gap-2 font-semibold">
                          <Image
                            alt=""
                            width={48}
                            height={33}
                            src={`/nhl-divisions/${division.toLowerCase()}.png`}
                          />
                          {division}
                        </h4>
                        <div
                          className={`grid gap-2 border-slate-300 ${conference === "Western" ? "border-l-2 pl-3" : "border-r-2 pr-3"}`}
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
                                  <span className="w-8 text-xs text-slate-500">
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
              <div className="text-center font-oswald md:col-start-2 md:row-start-1">
                <Trophy
                  aria-hidden="true"
                  className="mx-auto mb-2 size-8 text-slate-600"
                />
                Stanley Cup Final
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
