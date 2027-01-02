"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { useMatchupNHLGames } from "@gshl-hooks/features/useMatchupNHLGames";
import { useInjuryReport } from "@gshl-hooks/main/useInjuryReport";

import {
  countScheduledStarters,
  formatMatchupPlayerName,
  matchupPlayerInjuryDesignation,
  sortMatchupPlayersByInjury,
} from "@gshl-utils/features/matchup-details";
import { nhlGameStatus } from "@gshl-utils/features/nhl";
import { GameTeamLogo } from "./MatchupGameImpact";
import { MatchupPlayersToWatch } from "./MatchupPlayersToWatch";
import type { MatchupNHLGamesProps } from "@gshl-lib/types/matchup-props";

export function MatchupNHLGames({
  details,
  showActivePreview = true,
}: MatchupNHLGamesProps) {
  const schedule = useMatchupNHLGames(details);
  const injuryReport = useInjuryReport();
  const injuries = injuryReport.data?.injuries ?? [];
  if (schedule.isUpcoming) return <MatchupPlayersToWatch details={details} />;
  if (!schedule.isActive)
    return <MatchupPlayersToWatch details={details} previewOnly />;

  return (
    <div className="space-y-3 sm:space-y-4">
      <section
        aria-labelledby="matchup-nhl-games-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl"
      >
        {/* Compact single-row header with date, starters, and Daily Faceoff link */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id="matchup-nhl-games-heading"
              className="font-oswald text-base text-slate-900"
            >
              Today&apos;s NHL games
            </h2>
            {schedule.selectedDay?.dateLabel ? (
              <span className="text-xs text-slate-500">
                {schedule.selectedDay.dateLabel}
              </span>
            ) : null}
            {schedule.selectedDay &&
              schedule.data?.published &&
              !schedule.isLoading && (
                <div className="flex items-center gap-2 border-l border-slate-200 pl-3 text-xs">
                  <span className="font-medium text-slate-500">Starters</span>
                  {(["away", "home"] as const).map((side) => {
                    const players = schedule.rows.flatMap((row) =>
                      side === "away" ? row.awayPlayers : row.homePlayers,
                    );
                    const count =
                      injuryReport.data || !players.length
                        ? countScheduledStarters(players, injuries)
                        : null;
                    return (
                      <span
                        key={side}
                        className="inline-flex items-center gap-1"
                      >
                        <GameTeamLogo
                          team={details.teams[side]}
                          size={20}
                          showRank={false}
                        />
                        <span
                          className="text-xs font-bold tabular-nums text-slate-800"
                          title={
                            count === null
                              ? "Awaiting injury report"
                              : undefined
                          }
                        >
                          {count ?? "\u2014"}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
          </div>

          <a
            href="https://www.dailyfaceoff.com/starting-goalies"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Daily Faceoff starting goalies (opens in a new tab)"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            Starting goalies
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>

        {schedule.error ? (
          <p role="alert" className="px-3 py-2 text-xs text-slate-700">
            {schedule.error}{" "}
            <button
              type="button"
              onClick={schedule.retry}
              className="rounded underline focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Retry
            </button>
          </p>
        ) : null}

        {schedule.isLoading ? (
          <p role="status" className="px-4 py-3 text-sm text-slate-600">
            Loading today&apos;s games…
          </p>
        ) : schedule.data && schedule.rows.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-600">
            {schedule.data.published
              ? "No matchup players are in action today."
              : "Today's NHL schedule is not available yet."}
          </p>
        ) : schedule.rows.length > 0 ? (
          <ul className="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-2 sm:p-3 lg:grid-cols-3">
            {schedule.rows.map(({ game, awayPlayers, homePlayers }) => {
              const isLive =
                game.gameState === "LIVE" || game.gameState === "CRIT";
              return (
                <li
                  key={game.id}
                  className={`flex flex-col rounded-lg border px-2.5 py-2 ${
                    isLive
                      ? "border-emerald-200 bg-emerald-50/30"
                      : "border-slate-200/80 bg-slate-50/40"
                  }`}
                >
                  {/* Game header row */}
                  <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-200/60 pb-1.5">
                    <Link
                      href={`/nhl/matchup/${game.id}?season=${encodeURIComponent(details.matchup.seasonId)}&week=${encodeURIComponent(details.matchup.weekId)}`}
                      aria-label={`${game.awayTeam.abbrev} at ${game.homeTeam.abbrev} NHL matchup`}
                      className="inline-flex items-center gap-1 rounded px-0.5 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <NHLLogo
                        team={{ name: game.awayTeam.abbrev, logoUrl: "" }}
                        size={18}
                        className="!mx-0 shrink-0"
                      />
                      <span className="text-[11px] font-semibold text-slate-700">
                        {game.awayTeam.abbrev}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-[10px] text-slate-400"
                      >
                        @
                      </span>
                      <NHLLogo
                        team={{ name: game.homeTeam.abbrev, logoUrl: "" }}
                        size={18}
                        className="!mx-0 shrink-0"
                      />
                      <span className="text-[11px] font-semibold text-slate-700">
                        {game.homeTeam.abbrev}
                      </span>
                    </Link>

                    <div className="flex items-baseline gap-1 text-[11px] leading-none">
                      {game.awayTeam.score != null &&
                      game.homeTeam.score != null ? (
                        <>
                          <span className="font-bold tabular-nums text-slate-900">
                            {game.awayTeam.score}-{game.homeTeam.score}
                          </span>
                          <span
                            className={
                              isLive
                                ? "font-semibold text-emerald-700"
                                : "text-slate-500"
                            }
                          >
                            {nhlGameStatus(game)}
                          </span>
                        </>
                      ) : (
                        <span className="font-medium text-slate-500">
                          {nhlGameStatus(game)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Players in this game */}
                  <div className="flex min-w-0 flex-col gap-1">
                    {(
                      [
                        { side: "away", players: awayPlayers },
                        { side: "home", players: homePlayers },
                      ] as const
                    )
                      .filter(({ players }) => players.length > 0)
                      .map(({ side, players }) => {
                        const team = details.teams[side];
                        const sortedPlayers = sortMatchupPlayersByInjury(
                          players,
                          injuries,
                        );
                        const names = sortedPlayers
                          .map(formatMatchupPlayerName)
                          .join(", ");
                        return (
                          <div
                            key={side}
                            className="flex min-w-0 items-start gap-1.5 text-[11px] leading-4 text-slate-800"
                          >
                            <GameTeamLogo
                              team={team}
                              size={20}
                              showRank={false}
                            />
                            <span
                              className="min-w-0 break-words"
                              title={`${team?.name ?? side}: ${names}`}
                            >
                              {sortedPlayers.map((player, index) => {
                                const designation =
                                  matchupPlayerInjuryDesignation(
                                    player,
                                    injuries,
                                  );
                                return (
                                  <span key={player.id}>
                                    {index > 0 ? ", " : null}
                                    <span
                                      className={
                                        designation ? "text-red-700" : undefined
                                      }
                                    >
                                      {formatMatchupPlayerName(player)}
                                    </span>
                                    {designation ? (
                                      <span className="ml-1 inline-flex rounded bg-red-100 px-1 py-px text-[9px] font-semibold leading-none text-red-700">
                                        {designation}
                                      </span>
                                    ) : null}
                                  </span>
                                );
                              })}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
      {showActivePreview ? (
        <MatchupPlayersToWatch details={details} previewOnly />
      ) : null}
    </div>
  );
}
