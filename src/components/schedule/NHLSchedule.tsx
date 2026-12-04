"use client";

import { useState } from "react";
import Link from "next/link";
import { useNHLScheduleData } from "@gshl-hooks/features/useNHLScheduleData";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { WeeklyScheduleSkeleton } from "@gshl-skeletons";
import { buildNHLCalendarWeeks } from "@gshl-utils/features/nhl-calendar";
import { nhlGameStatus } from "@gshl-utils/features/nhl";

export function NHLSchedule() {
  const [view, setView] = useState<"games" | "teams">("games");
  const {
    data,
    teams,
    teamsLoading,
    teamsError,
    week,
    isLoading,
    error,
    retry,
    getMatchupHref,
  } = useNHLScheduleData();
  if (isLoading) return <WeeklyScheduleSkeleton />;
  return (
    <div className="space-y-5 px-3 py-6">
      {error && (
        <p role="alert" className="text-center text-sm">
          {error}{" "}
          <button className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      {!week && !error && (
        <p className="text-center text-sm text-gray-500">
          Select a week to see NHL games.
        </p>
      )}
      {data && !data.published && (
        <p className="text-center text-sm text-gray-500">
          The NHL schedule has not been published for this season.
        </p>
      )}
      <div
        role="group"
        aria-label="Schedule view"
        className="flex justify-center gap-2"
      >
        {(["games", "teams"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={view === mode}
            onClick={() => setView(mode)}
            className={`rounded-lg border px-4 py-2 text-sm font-semibold focus-visible:ring-2 ${view === mode ? "bg-gray-900 text-white" : "bg-white hover:bg-gray-100"}`}
          >
            {mode === "games" ? "By day" : "By team"}
          </button>
        ))}
      </div>
      {buildNHLCalendarWeeks(data?.gameWeek ?? []).map((days) => (
        <div key={days[0]!.date} className="space-y-4">
          {data && data.gameWeek.length > 7 && (
            <h2 className="text-sm font-semibold">Week of {days[0]!.date}</h2>
          )}
          {view === "teams" && data?.published && (
            <>
              {teamsLoading && (
                <p role="status" className="text-center text-sm">
                  Loading team list...
                </p>
              )}
              {teamsError && (
                <p role="alert" className="text-center text-sm">
                  Unable to load the full team list. Showing teams with
                  scheduled games.
                </p>
              )}
              <p className="text-center text-xs text-gray-500">
                @ = away / vs = home / - = off day
              </p>
              <div
                className="overflow-x-auto rounded-lg border"
                role="region"
                aria-label="Team weekly schedule"
                tabIndex={0}
              >
                <table className="w-full min-w-[800px] border-collapse bg-white text-center text-xs">
                  <caption className="sr-only">
                    NHL opponents by team and day
                  </caption>
                  <thead>
                    <tr className="bg-gray-100">
                      <th
                        scope="col"
                        className="sticky left-0 z-10 bg-gray-100 p-3 text-left"
                      >
                        Team
                      </th>
                      {days.map((day) => (
                        <th key={day.date} scope="col" className="p-3">
                          {new Intl.DateTimeFormat("en-US", {
                            weekday: "long",
                            month: "short",
                            day: "numeric",
                            timeZone: "UTC",
                          }).format(new Date(day.date + "T12:00:00Z"))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((team) => (
                      <tr key={team} className="border-t">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 bg-white p-3 text-left"
                        >
                          <span className="flex items-center gap-2">
                            <NHLLogo
                              team={{ name: team, logoUrl: "" }}
                              size={24}
                              className="!mx-0"
                            />
                            {team}
                          </span>
                        </th>
                        {days.map((day) => {
                          const games = day.games
                            .filter(
                              (g) =>
                                g.awayTeam.abbrev === team ||
                                g.homeTeam.abbrev === team,
                            )
                            .sort((a, b) =>
                              a.startTimeUTC.localeCompare(b.startTimeUTC),
                            );
                          return (
                            <td
                              key={day.date}
                              className={`border-l p-2 ${games.length ? "bg-blue-50" : "text-gray-400"}`}
                            >
                              {games.length ? (
                                games.map((game) => {
                                  const away = game.awayTeam.abbrev === team;
                                  const opponent = away
                                    ? game.homeTeam
                                    : game.awayTeam;
                                  return (
                                    <Link
                                      key={game.id}
                                      href={getMatchupHref(game.id)}
                                      prefetch={false}
                                      title={nhlGameStatus(game)}
                                      aria-label={
                                        team +
                                        (away ? " at " : " versus ") +
                                        opponent.abbrev +
                                        ". " +
                                        nhlGameStatus(game)
                                      }
                                      className="flex min-h-11 items-center justify-center gap-1 rounded font-semibold hover:bg-blue-100 focus-visible:ring-2"
                                    >
                                      {away ? "@" : "vs"}{" "}
                                      <NHLLogo
                                        team={{
                                          name: opponent.abbrev,
                                          logoUrl: "",
                                        }}
                                        size={22}
                                        className="!mx-0"
                                      />
                                      {opponent.abbrev}
                                    </Link>
                                  );
                                })
                              ) : (
                                <span
                                  aria-label={
                                    data.gameWeek.some(
                                      (selected) => selected.date === day.date,
                                    )
                                      ? "No game"
                                      : "Outside selected week"
                                  }
                                >
                                  {data.gameWeek.some(
                                    (selected) => selected.date === day.date,
                                  )
                                    ? "-"
                                    : "N/A"}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {view === "games" && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-7 lg:gap-2">
              {days.map((day) => (
                <section
                  key={day.date}
                  className="overflow-hidden rounded-lg border bg-white"
                >
                  <h2 className="bg-gray-100 px-4 py-3 text-sm font-bold lg:px-2 lg:text-xs">
                    {new Intl.DateTimeFormat("en-US", {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${day.date}T12:00:00Z`))}
                  </h2>
                  {!day.games.length && (
                    <p className="px-4 py-4 text-sm text-gray-500">
                      {data?.gameWeek.some(
                        (selected) => selected.date === day.date,
                      )
                        ? "No NHL games scheduled."
                        : "Outside selected week."}
                    </p>
                  )}
                  {[...day.games]
                    .sort((a, b) =>
                      a.startTimeUTC.localeCompare(b.startTimeUTC),
                    )
                    .map((game) => {
                      const hasScore = [
                        "LIVE",
                        "CRIT",
                        "FINAL",
                        "OFF",
                      ].includes(game.gameState);
                      const awayScore = hasScore
                        ? (game.awayTeam.score ?? "–")
                        : "–";
                      const homeScore = hasScore
                        ? (game.homeTeam.score ?? "–")
                        : "–";
                      const status = nhlGameStatus(game);
                      const awayName = `${game.awayTeam.placeName.default} ${game.awayTeam.commonName?.default ?? game.awayTeam.abbrev}`;
                      const homeName = `${game.homeTeam.placeName.default} ${game.homeTeam.commonName?.default ?? game.homeTeam.abbrev}`;
                      return (
                        <Link
                          key={game.id}
                          className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_5.5rem] items-center gap-2 border-t px-3 py-2 transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gray-700 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_7rem] sm:px-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-1 lg:px-1"
                          href={getMatchupHref(game.id)}
                          prefetch={false}
                          aria-label={`${awayName} at ${homeName}${hasScore ? `, ${awayScore} to ${homeScore}` : ""}. ${status}. GSHL player matchup details.`}
                        >
                          <span
                            className="flex items-center justify-end gap-1.5"
                            title={awayName}
                          >
                            <NHLLogo
                              team={{ name: game.awayTeam.abbrev, logoUrl: "" }}
                              size={28}
                              className="!mx-0 shrink-0"
                            />
                            <span className="hidden text-xs font-medium sm:inline lg:hidden">
                              {game.awayTeam.abbrev}
                            </span>
                            <span className="w-5 text-center text-sm font-bold tabular-nums">
                              {awayScore}
                            </span>
                          </span>
                          <span
                            className="text-xs text-gray-400"
                            aria-hidden="true"
                          >
                            @
                          </span>
                          <span
                            className="flex items-center gap-1.5"
                            title={homeName}
                          >
                            <span className="w-5 text-center text-sm font-bold tabular-nums">
                              {homeScore}
                            </span>
                            <NHLLogo
                              team={{ name: game.homeTeam.abbrev, logoUrl: "" }}
                              size={28}
                              className="!mx-0 shrink-0"
                            />
                            <span className="hidden text-xs font-medium sm:inline lg:hidden">
                              {game.homeTeam.abbrev}
                            </span>
                          </span>
                          <span
                            className={`whitespace-nowrap text-right text-[10px] sm:text-xs lg:col-span-3 lg:text-center ${game.gameState === "LIVE" || game.gameState === "CRIT" ? "font-bold text-green-700" : "text-gray-500"}`}
                          >
                            {status}
                          </span>
                        </Link>
                      );
                    })}
                </section>
              ))}
            </div>
          )}
        </div>
      ))}
      <p className="text-center text-xs text-gray-500">
        Source:{" "}
        <a
          className="underline"
          href="https://www.nhl.com/schedule"
          target="_blank"
          rel="noreferrer"
        >
          NHL
        </a>
      </p>
    </div>
  );
}
