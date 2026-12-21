"use client";

import { Fragment, useMemo, useState } from "react";
import Image from "next/image";
import { useNHLStandingsData } from "@gshl-hooks/features/useNHLStandingsData";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { StandingsSkeleton } from "@gshl-skeletons";
import { TableViewport } from "@gshl-components/ui/TableViewport";
import { cn } from "@gshl-utils";
import {
  NHL_DIVISION_ORDER,
  buildNHLPlayoffBracket,
  getNHLPlayoffTeams,
} from "@gshl-utils/features/nhl";

import { NHLPlayoffResults } from "./NHLPlayoffResults";

const DIVISION_LOGOS = new Set<string>(
  NHL_DIVISION_ORDER.map((division) => division.toLowerCase()),
);

export function NHLStandings() {
  const { data, isLoading, error, retry, rosterCounts } = useNHLStandingsData();
  const [viewMode, setViewMode] = useState<"divisional" | "overall">(
    "divisional",
  );

  const divisions = useMemo(() => {
    const names = [
      ...new Set(data?.standings.map((team) => team.divisionName) ?? []),
    ];
    return names.sort((a, b) => {
      const order = (name: string) => {
        const index = NHL_DIVISION_ORDER.findIndex(
          (division) => division === name,
        );
        return index === -1 ? 4 : index;
      };
      return order(a) - order(b) || a.localeCompare(b);
    });
  }, [data?.standings]);

  const overallTeams = useMemo(() => {
    return [...(data?.standings ?? [])].sort(
      (a, b) =>
        b.points - a.points ||
        a.gamesPlayed - b.gamesPlayed ||
        b.wins - a.wins ||
        b.goalDifferential - a.goalDifferential ||
        a.teamName.default.localeCompare(b.teamName.default),
    );
  }, [data?.standings]);

  if (isLoading) return <StandingsSkeleton />;

  const playoffTeams = getNHLPlayoffTeams(data);
  const bracket = buildNHLPlayoffBracket(data?.standings ?? []);
  const standings = data?.standings ?? [];

  const renderTeamRow = (
    team: (typeof standings)[number],
    rank: number,
    showDivisionBadge: boolean,
  ) => (
    <tr
      key={team.teamAbbrev.default}
      className={cn(
        "border-t border-slate-100",
        playoffTeams.has(team.teamAbbrev.default) && "bg-slate-100/80",
      )}
    >
      <th
        scope="row"
        className="whitespace-nowrap px-3 py-2.5 text-left font-normal"
      >
        <span className="inline-flex items-center gap-1.5 sm:gap-2">
          <span className="w-5 text-right text-xs font-semibold tabular-nums text-slate-400">
            {data?.isPreseason ? "–" : rank}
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
            className="font-medium text-slate-900 sm:hidden"
            title={team.teamName.default}
          >
            {team.teamAbbrev.default}
          </span>
          <span className="hidden font-medium text-slate-900 sm:inline">
            {team.teamName.default}
          </span>
          {showDivisionBadge ? (
            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              {team.divisionName.slice(0, 3)}
            </span>
          ) : null}
          {playoffTeams.has(team.teamAbbrev.default) && (
            <span className="sr-only">, in playoff position</span>
          )}
        </span>
      </th>
      <td data-stat-group="usage" className="px-2 text-slate-600">
        {team.gamesPlayed}
      </td>
      <td
        data-stat-group="record"
        className="px-2 font-semibold text-slate-900"
      >
        {team.wins}–{team.losses}–{team.otLosses}
      </td>
      <td data-stat-group="record" className="px-2 font-bold text-slate-950">
        {team.points}
      </td>
      <td data-stat-group="record" className="px-2 text-slate-700">
        {team.goalDifferential > 0 ? "+" : ""}
        {team.goalDifferential}
      </td>
      <td className="px-2 text-slate-600">
        {rosterCounts === undefined ? (
          <span aria-label="Loading GSHL player count">—</span>
        ) : (
          (rosterCounts[team.teamAbbrev.default] ?? 0)
        )}
      </td>
    </tr>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-3">
      {data?.isPreseason && (
        <p className="text-center text-xs text-slate-500">
          Preseason · Regular-season totals start at zero.
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm">
          {error}{" "}
          <button type="button" className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      {data && !standings.length && (
        <p className="text-center text-sm text-slate-500">
          NHL standings are not available yet.
        </p>
      )}
      {standings.length > 0 && (
        <section
          aria-label="NHL standings"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              {viewMode === "divisional"
                ? "Divisional standings"
                : "Overall league standings"}
            </h2>
            <div
              role="group"
              aria-label="NHL standings view"
              className="inline-flex rounded-xl bg-slate-100 p-1"
            >
              {(
                [
                  { key: "divisional", label: "Divisional" },
                  { key: "overall", label: "Overall" },
                ] as const
              ).map(({ key, label }) => {
                const active = viewMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(key)}
                    className={cn(
                      "min-h-8 rounded-lg px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                      active
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-950",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <TableViewport
              ariaLabel={
                viewMode === "divisional"
                  ? "Divisional NHL standings"
                  : "Overall NHL standings"
              }
              className="w-full [&_table]:!w-full"
              viewportClassName="rounded-none border-0"
            >
              <table className="w-full text-right text-sm tabular-nums max-sm:text-xs max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
                <caption className="sr-only">
                  {viewMode === "divisional"
                    ? "Divisional NHL standings."
                    : "Overall NHL standings."}{" "}
                  OT means overtime and shootout losses. RP counts all currently
                  rostered GSHL players, including bench and injured players.
                </caption>
                {viewMode === "overall" ? (
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 text-left">
                        Team
                      </th>
                      {["GP", "Record", "PTS", "+/−"].map((label) => (
                        <th
                          data-stat-group={label === "GP" ? "usage" : "record"}
                          scope="col"
                          className="px-2 py-2.5"
                          key={label}
                        >
                          {label}
                        </th>
                      ))}
                      <th scope="col" className="px-2 py-2.5">
                        RP
                      </th>
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {viewMode === "overall"
                    ? overallTeams.map((team, index) =>
                        renderTeamRow(team, index + 1, true),
                      )
                    : divisions.map((division, divisionIndex) => {
                        const teams = standings
                          .filter((team) => team.divisionName === division)
                          .sort(
                            (a, b) => a.divisionSequence - b.divisionSequence,
                          );
                        const divisionSlug = division.toLowerCase();
                        const hasLogo = DIVISION_LOGOS.has(divisionSlug);
                        const conferenceName = teams[0]?.conferenceName;

                        return (
                          <Fragment key={division}>
                            <tr
                              className={cn(
                                "border-b border-slate-300 bg-slate-200/85 text-xs font-semibold uppercase tracking-wide text-slate-600",
                                divisionIndex > 0 &&
                                  "border-t-2 border-t-slate-300",
                              )}
                            >
                              <th
                                scope="col"
                                className="border-l-4 border-l-slate-900 px-3 py-2.5 text-left normal-case tracking-normal"
                              >
                                <div className="flex items-center gap-2">
                                  {hasLogo ? (
                                    <Image
                                      src={`/nhl-divisions/${divisionSlug}.png`}
                                      alt=""
                                      width={36}
                                      height={24}
                                      className="h-6 w-9 shrink-0 object-contain"
                                    />
                                  ) : null}
                                  <div className="min-w-0">
                                    <span className="block truncate text-sm font-extrabold tracking-tight text-slate-950 sm:text-base">
                                      {division}
                                    </span>
                                    {conferenceName ? (
                                      <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
                                        {conferenceName} Conference
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </th>
                              {["GP", "Record", "PTS", "+/−"].map((label) => (
                                <th
                                  data-stat-group={
                                    label === "GP" ? "usage" : "record"
                                  }
                                  scope="col"
                                  className="px-2 py-2.5 align-bottom"
                                  key={`${division}-${label}`}
                                >
                                  {label}
                                </th>
                              ))}
                              <th
                                scope="col"
                                className="px-2 py-2.5 align-bottom"
                              >
                                RP
                              </th>
                            </tr>
                            {teams.map((team) =>
                              renderTeamRow(team, team.divisionSequence, false),
                            )}
                          </Fragment>
                        );
                      })}
                </tbody>
              </table>
            </TableViewport>
          </div>
        </section>
      )}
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
            <div className="mx-auto flex max-w-2xl flex-col items-center gap-4">
              {bracket
                .filter((side) => side.conference === "Eastern")
                .map(({ conference, groups }) => (
                  <section
                    key={conference}
                    aria-label={conference + " Conference"}
                    className="w-full space-y-2"
                  >
                    <h3 className="text-center text-xs font-bold uppercase tracking-widest text-slate-500">
                      {conference} Conference
                    </h3>
                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                      {groups.map(({ division, matchups }) => (
                        <section
                          key={division}
                          aria-label={division + " Division"}
                          className="rounded-lg border border-slate-200 bg-white p-2 sm:p-3"
                        >
                          <header className="mb-2 flex items-center justify-center gap-1.5 border-b border-slate-100 pb-1.5">
                            <Image
                              alt=""
                              width={32}
                              height={22}
                              src={`/nhl-divisions/${division.toLowerCase()}.png`}
                              className="h-5 w-7 shrink-0 object-contain"
                            />
                            <span className="truncate text-xs font-bold text-slate-900 sm:text-sm">
                              {division}
                            </span>
                          </header>
                          <div className="grid gap-2">
                            {matchups.map((pair) => (
                              <div
                                key={pair[0].teamAbbrev.default}
                                className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-slate-50/40"
                              >
                                {pair.map((team) => (
                                  <div
                                    key={team.teamAbbrev.default}
                                    title={team.teamName.default}
                                    className="flex items-center gap-2 px-2 py-1.5 text-xs sm:text-sm"
                                  >
                                    <span className="w-7 shrink-0 text-center text-[11px] font-semibold tabular-nums text-slate-500">
                                      {team.divisionSequence <= 3
                                        ? team.divisionSequence
                                        : `WC${team.wildcardSequence}`}
                                    </span>
                                    <NHLLogo
                                      team={{
                                        name: team.teamAbbrev.default,
                                        logoUrl: "",
                                      }}
                                      size={22}
                                      className="!mx-0 shrink-0"
                                    />
                                    <span className="font-bold tracking-wide text-slate-900">
                                      {team.teamAbbrev.default}
                                    </span>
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
              <div className="flex items-center justify-center py-1">
                <Image
                  src="/awards/gshl-cup-transparent.png"
                  alt="Stanley Cup"
                  width={72}
                  height={96}
                  className="h-20 w-14 object-contain sm:h-24 sm:w-16"
                />
              </div>
              {bracket
                .filter((side) => side.conference === "Western")
                .map(({ conference, groups }) => (
                  <section
                    key={conference}
                    aria-label={conference + " Conference"}
                    className="w-full space-y-2"
                  >
                    <h3 className="text-center text-xs font-bold uppercase tracking-widest text-slate-500">
                      {conference} Conference
                    </h3>
                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                      {groups.map(({ division, matchups }) => (
                        <section
                          key={division}
                          aria-label={division + " Division"}
                          className="rounded-lg border border-slate-200 bg-white p-2 sm:p-3"
                        >
                          <header className="mb-2 flex items-center justify-center gap-1.5 border-b border-slate-100 pb-1.5">
                            <Image
                              alt=""
                              width={32}
                              height={22}
                              src={`/nhl-divisions/${division.toLowerCase()}.png`}
                              className="h-5 w-7 shrink-0 object-contain"
                            />
                            <span className="truncate text-xs font-bold text-slate-900 sm:text-sm">
                              {division}
                            </span>
                          </header>
                          <div className="grid gap-2">
                            {matchups.map((pair) => (
                              <div
                                key={pair[0].teamAbbrev.default}
                                className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-slate-50/40"
                              >
                                {pair.map((team) => (
                                  <div
                                    key={team.teamAbbrev.default}
                                    title={team.teamName.default}
                                    className="flex items-center gap-2 px-2 py-1.5 text-xs sm:text-sm"
                                  >
                                    <span className="w-7 shrink-0 text-center text-[11px] font-semibold tabular-nums text-slate-500">
                                      {team.divisionSequence <= 3
                                        ? team.divisionSequence
                                        : `WC${team.wildcardSequence}`}
                                    </span>
                                    <NHLLogo
                                      team={{
                                        name: team.teamAbbrev.default,
                                        logoUrl: "",
                                      }}
                                      size={22}
                                      className="!mx-0 shrink-0"
                                    />
                                    <span className="font-bold tracking-wide text-slate-900">
                                      {team.teamAbbrev.default}
                                    </span>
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
            </div>
          )}
        </section>
      )}
    </div>
  );
}
