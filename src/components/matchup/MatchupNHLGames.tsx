"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { useMatchupNHLGames } from "@gshl-hooks/features/useMatchupNHLGames";
import { useInjuryReport } from "@gshl-hooks/main/useInjuryReport";
import type { MatchupDetailsPayload } from "@gshl-types";
import {
  countScheduledStarters,
  formatMatchupPlayerName,
  matchupPlayerInjuryDesignation,
  sortMatchupPlayersByInjury,
} from "@gshl-utils/features/matchup-details";
import { nhlGameStatus } from "@gshl-utils/features/nhl";
import { GameTeamLogo } from "./MatchupGameImpact";
import { MatchupPlayersToWatch } from "./MatchupPlayersToWatch";

export function MatchupNHLGames({
  details,
  showActivePreview = true,
}: {
  details: MatchupDetailsPayload;
  showActivePreview?: boolean;
}) {
  const schedule = useMatchupNHLGames(details);
  const injuryReport = useInjuryReport();
  const injuries = injuryReport.data?.injuries ?? [];
  if (schedule.isUpcoming) return <MatchupPlayersToWatch details={details} />;
  if (!schedule.isActive)
    return <MatchupPlayersToWatch details={details} previewOnly />;

  return (
    <>
      {showActivePreview ? (
        <MatchupPlayersToWatch details={details} previewOnly />
      ) : null}
      <section
        aria-labelledby="matchup-nhl-games-heading"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm sm:rounded-2xl"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-3 py-2">
          <h2
            id="matchup-nhl-games-heading"
            className="font-oswald text-base text-slate-900"
          >
            Today&apos;s NHL games
          </h2>
          <span className="shrink-0 text-xs text-slate-500">
            {schedule.selectedDay?.dateLabel}
          </span>
        </div>
        <a
          href="https://www.dailyfaceoff.com/starting-goalies"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Daily Faceoff starting goalies (opens in a new tab)"
          className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500"
        >
          Daily Faceoff starting goalies
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
        {schedule.selectedDay &&
          schedule.data?.published &&
          !schedule.isLoading && (
            <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-1.5 text-xs">
              <span className="font-medium text-slate-600">Starters</span>
              {(["away", "home"] as const).map((side) => {
                const players = schedule.rows.flatMap((row) =>
                  side === "away" ? row.awayPlayers : row.homePlayers,
                );
                const count =
                  injuryReport.data || !players.length
                    ? countScheduledStarters(players, injuries)
                    : null;
                return (
                  <span key={side} className="inline-flex items-center gap-1.5">
                    <GameTeamLogo
                      team={details.teams[side]}
                      size={20}
                      showRank={false}
                    />
                    <span
                      className="text-sm font-semibold tabular-nums"
                      title={
                        count === null ? "Awaiting injury report" : undefined
                      }
                    >
                      {count ?? "\u2014"}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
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
          <p role="status" className="px-3 py-2 text-sm text-slate-600">
            Loading today&apos;s games…
          </p>
        ) : schedule.data && schedule.rows.length === 0 ? (
          <p className="px-3 py-2 text-sm text-slate-600">
            {schedule.data.published
              ? "No matchup players are in action today."
              : "Today's NHL schedule is not available yet."}
          </p>
        ) : schedule.rows.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {schedule.rows.map(({ game, awayPlayers, homePlayers }) => {
              return (
                <li key={game.id} className="px-3 py-2">
                  <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <div className="flex flex-col items-center justify-center gap-1 text-center">
                      <Link
                        href={`/nhl/matchup/${game.id}?season=${encodeURIComponent(details.matchup.seasonId)}&week=${encodeURIComponent(details.matchup.weekId)}`}
                        aria-label={`${game.awayTeam.abbrev} at ${game.homeTeam.abbrev} NHL matchup`}
                        className="flex h-7 items-center gap-1 rounded px-1 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <NHLLogo
                          team={{ name: game.awayTeam.abbrev, logoUrl: "" }}
                          size={20}
                          className="!mx-0 shrink-0"
                        />
                        <span
                          aria-hidden="true"
                          className="text-[10px] text-slate-400"
                        >
                          @
                        </span>
                        <NHLLogo
                          team={{ name: game.homeTeam.abbrev, logoUrl: "" }}
                          size={20}
                          className="!mx-0 shrink-0"
                        />
                      </Link>
                      <div className="flex items-baseline gap-1 text-xs leading-none text-slate-600">
                        <span className="font-semibold tabular-nums text-slate-900">
                          {game.awayTeam.score != null &&
                          game.homeTeam.score != null
                            ? `${game.awayTeam.score} - ${game.homeTeam.score}`
                            : nhlGameStatus(game)}
                        </span>
                        {game.awayTeam.score != null &&
                        game.homeTeam.score != null ? (
                          <span className="text-[11px] text-slate-500">
                            {nhlGameStatus(game)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col justify-center gap-1 border-l border-slate-100 pl-3">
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
                              className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-slate-800"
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
                                          designation
                                            ? "text-red-700"
                                            : undefined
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
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </>
  );
}
