"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import {
  usePlayersByIds,
  usePlayerStats,
  useStandingsData,
} from "@gshl-hooks";
import { StandingsSkeleton } from "@gshl-skeletons";
import type {
  GSHLLeaderCategoryBoard,
  GSHLLeadersProps,
  GSHLPlayerLeaderEntry,
  GSHLTeamLeaderEntry,
} from "@gshl-types";
import {
  buildGSHLPlayerLeaderBoards,
  buildGSHLTeamLeaderBoards,
  cn,
} from "@gshl-utils";

function PlayerLeaderCard({
  board,
}: {
  board: GSHLLeaderCategoryBoard<GSHLPlayerLeaderEntry>;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
        <h3 className="text-sm font-bold text-slate-900">{board.label}</h3>
        <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
          {board.stat === "SVP" ? "SV%" : board.stat}
        </span>
      </header>
      {board.entries.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-xs text-slate-500">
          No recorded stats yet.
        </p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {board.entries.map((entry, index) => (
            <li
              key={`${board.stat}-${entry.playerId}`}
              className={cn(
                "flex items-center gap-2.5 px-3.5 py-2",
                index === 0 && "bg-slate-50/70",
              )}
            >
              <span
                className={cn(
                  "w-4 shrink-0 text-center text-xs font-bold tabular-nums",
                  index === 0 ? "text-slate-950" : "text-slate-400",
                )}
              >
                {index + 1}
              </span>
              {entry.nhlTeam ? (
                <NHLLogo
                  team={{ name: entry.nhlTeam, logoUrl: "" }}
                  size={20}
                  className="!mx-0 shrink-0"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-900">
                  <PlayerProfileTrigger
                    playerId={entry.playerId}
                    name={entry.name}
                  />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  {entry.gshlTeamLogoUrl ? (
                    <Image
                      src={entry.gshlTeamLogoUrl}
                      alt=""
                      width={14}
                      height={14}
                      className="h-3.5 w-3.5 shrink-0 object-contain"
                    />
                  ) : null}
                  <span className="truncate">
                    {entry.gshlTeamName ?? entry.gshlTeamAbbr ?? "Free Agent"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0 tabular-nums">{entry.gp} GP</span>
                </div>
              </div>
              <span
                className={cn(
                  "shrink-0 font-mono text-sm tabular-nums",
                  index === 0
                    ? "font-extrabold text-slate-950"
                    : "font-semibold text-slate-700",
                )}
              >
                {entry.formattedValue}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function TeamLeaderCard({
  board,
  seasonId,
}: {
  board: GSHLLeaderCategoryBoard<GSHLTeamLeaderEntry>;
  seasonId: string | null;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
        <h3 className="text-sm font-bold text-slate-900">{board.label}</h3>
        <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
          {board.stat === "SVP" ? "SV%" : board.stat}
        </span>
      </header>
      {board.entries.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-xs text-slate-500">
          No recorded stats yet.
        </p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {board.entries.map((entry, index) => {
            const href =
              entry.ownerId && seasonId
                ? `/lockerroom?view=roster&owner=${encodeURIComponent(entry.ownerId)}&season=${encodeURIComponent(seasonId)}`
                : null;
            const identity = (
              <>
                {entry.logoUrl ? (
                  <Image
                    src={entry.logoUrl}
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6 shrink-0 object-contain"
                  />
                ) : (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                    {entry.abbr.slice(0, 3)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {entry.name}
                  </div>
                  <div className="text-[11px] tabular-nums text-slate-500">
                    {entry.record}
                  </div>
                </div>
              </>
            );

            return (
              <li
                key={`${board.stat}-${entry.teamId}`}
                className={cn(
                  "flex items-center gap-2.5 px-3.5 py-2",
                  index === 0 && "bg-slate-50/70",
                )}
              >
                <span
                  className={cn(
                    "w-4 shrink-0 text-center text-xs font-bold tabular-nums",
                    index === 0 ? "text-slate-950" : "text-slate-400",
                  )}
                >
                  {index + 1}
                </span>
                {href ? (
                  <Link
                    href={href}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                  >
                    {identity}
                  </Link>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {identity}
                  </div>
                )}
                <span
                  className={cn(
                    "shrink-0 font-mono text-sm tabular-nums",
                    index === 0
                      ? "font-extrabold text-slate-950"
                      : "font-semibold text-slate-700",
                  )}
                >
                  {entry.formattedValue}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function GSHLLeaders({ mode }: GSHLLeadersProps) {
  const {
    selectedSeason,
    selectedSeasonId,
    teams,
    stats,
    isLoading: standingsLoading,
  } = useStandingsData({
    standingsType: "overall",
    includeMatchups: false,
  });

  const isPlayersMode = mode === "players";
  const playerTotalsQuery = usePlayerStats({
    seasonId: selectedSeasonId ?? undefined,
    enabled: isPlayersMode && Boolean(selectedSeasonId),
    includeDaily: false,
    includeWeekly: false,
    includeSplits: false,
    includeTotals: true,
  });

  const playerIds = useMemo(
    () =>
      isPlayersMode
        ? playerTotalsQuery.totals.map((row) => String(row.playerId))
        : [],
    [isPlayersMode, playerTotalsQuery.totals],
  );

  const { data: players = [], isLoading: playersLoading } = usePlayersByIds(
    playerIds,
    isPlayersMode && !playerTotalsQuery.status.isLoading && playerIds.length > 0,
  );

  const playerBoards = useMemo(
    () =>
      isPlayersMode
        ? buildGSHLPlayerLeaderBoards(playerTotalsQuery.totals, players, teams)
        : [],
    [isPlayersMode, playerTotalsQuery.totals, players, teams],
  );

  const teamBoards = useMemo(
    () =>
      !isPlayersMode
        ? buildGSHLTeamLeaderBoards(stats, teams, selectedSeason ?? null)
        : [],
    [isPlayersMode, selectedSeason, stats, teams],
  );

  const isLoading =
    standingsLoading ||
    (isPlayersMode && (playerTotalsQuery.status.isLoading || playersLoading));

  if (isLoading) return <StandingsSkeleton />;

  const skaterBoards = playerBoards.filter((board) => board.group === "skater");
  const goalieBoards = playerBoards.filter((board) => board.group === "goalie");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 py-5">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            {selectedSeason?.name ?? "Season"} GSHL Leaders
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-slate-950">
            {isPlayersMode
              ? "Regular-season player leaders"
              : "Regular-season team category leaders"}
          </h2>
        </div>
        {isPlayersMode ? (
          <Link
            href={
              selectedSeasonId
                ? `/stats?season=${encodeURIComponent(selectedSeasonId)}`
                : "/stats"
            }
            className="gshl-text-action"
          >
            Full stats table
          </Link>
        ) : null}
      </div>

      {isPlayersMode ? (
        <>
          <section aria-labelledby="gshl-skater-leaders-heading" className="space-y-3">
            <h3
              id="gshl-skater-leaders-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              Skaters
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {skaterBoards.map((board) => (
                <PlayerLeaderCard key={`skater-${board.stat}`} board={board} />
              ))}
            </div>
          </section>

          <section aria-labelledby="gshl-goalie-leaders-heading" className="space-y-3">
            <h3
              id="gshl-goalie-leaders-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              Goalies
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {goalieBoards.map((board) => (
                <PlayerLeaderCard key={`goalie-${board.stat}`} board={board} />
              ))}
            </div>
          </section>
        </>
      ) : (
        <section aria-labelledby="gshl-team-leaders-heading" className="space-y-3">
          <h3 id="gshl-team-leaders-heading" className="sr-only">
            GSHL team leaders
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teamBoards.map((board) => (
              <TeamLeaderCard
                key={`team-${board.stat}`}
                board={board}
                seasonId={selectedSeasonId ?? null}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
