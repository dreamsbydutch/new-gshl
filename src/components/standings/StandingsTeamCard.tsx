"use client";

import { useLeagueToday } from "../../hooks/features/useLeagueToday";
import Image from "next/image";
import type {
  StandingsCategoryRanksProps,
  StandingsGameListProps,
  StandingsTeamCardProps,
} from "@gshl-types";
import { useStandingsTeamDetail } from "@gshl-hooks";
import { cn, formatRank } from "@gshl-utils";
import {
  formatStatValue,
  groupMatchupCategories,
  resolveMatchupCategories,
} from "@gshl-utils/features/matchup-details";

const RESULT_TONE_CLASS = {
  win: "text-emerald-700",
  loss: "text-rose-700",
  tie: "text-amber-700",
  upcoming: "text-slate-600",
} as const;

function isTopEight(rank: number | null | undefined): rank is number {
  return rank != null && Number.isInteger(rank) && rank >= 1 && rank <= 8;
}

function StandingsGameList({
  emptyLabel,
  games,
  title,
}: StandingsGameListProps) {
  return (
    <div
      className={cn(
        "min-w-0",
        title === "Current"
          ? "rounded bg-sky-50"
          : "[@container(min-width:24rem)]:col-span-2 [@container(min-width:42rem)]:col-span-3",
      )}
    >
      <p className="text-center text-[9px] font-bold uppercase leading-3 tracking-wide text-slate-500">
        {title}
      </p>
      {games.length ? (
        <ul className="flex">
          {games.map((game, index) => {
            const distance =
              title === "Recent" ? games.length - index - 1 : index;
            const venue =
              game.venueLabel ??
              (game.resultLabel === "@"
                ? "@"
                : game.resultLabel === "vs"
                  ? "v"
                  : "");
            const description = [
              game.weekLabel,
              venue === "@" ? "Away at" : venue === "v" ? "Home vs" : "Against",
              game.opponentName,
              isTopEight(game.opponentRank)
                ? "power rank " + game.opponentRank
                : "",
              game.resultLabel,
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <li
                key={game.id}
                className={cn(
                  "min-w-0 flex-1 text-center",
                  distance === 1 &&
                    "hidden [@container(min-width:24rem)]:block",
                  distance >= 2 && "hidden [@container(min-width:42rem)]:block",
                )}
                title={description}
              >
                <span className="sr-only">{description}</span>
                <div
                  aria-hidden="true"
                  className="grid min-h-7 grid-cols-[auto_auto] items-center justify-center gap-x-0.5 [@container(max-width:15rem)]:flex [@container(max-width:15rem)]:flex-col [@container(min-width:30rem)]:flex [@container(min-width:30rem)]:flex-wrap [@container(min-width:30rem)]:gap-x-1"
                >
                  <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center [@container(min-width:30rem)]:h-8 [@container(min-width:30rem)]:w-8">
                    {game.opponentLogoUrl ? (
                      <Image
                        src={game.opponentLogoUrl}
                        alt=""
                        width={32}
                        height={32}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center rounded bg-slate-200 text-[10px] font-semibold">
                        {game.opponentName.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    {isTopEight(game.opponentRank) && (
                      <span className="absolute -bottom-px -left-0.5 rounded bg-white px-0.5 text-[8px] font-bold leading-none ring-1 ring-slate-200">
                        #{game.opponentRank}
                      </span>
                    )}
                  </span>
                  <span className="contents [@container(min-width:30rem)]:flex [@container(min-width:30rem)]:flex-none [@container(min-width:30rem)]:flex-col [@container(min-width:30rem)]:items-start">
                    <span className="whitespace-nowrap text-[9px] leading-3 text-slate-500">
                      {game.weekLabel}
                      <span className="[@container(max-width:275px)]:hidden">
                        {" "}
                        {venue}
                      </span>
                    </span>
                    {(game.isComplete || title === "Current") && (
                      <span
                        className={cn(
                          "col-span-2 whitespace-nowrap text-center text-[10px] font-bold tabular-nums leading-3",
                          RESULT_TONE_CLASS[game.resultTone],
                        )}
                      >
                        {game.resultLabel}
                      </span>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-center text-[10px] text-slate-500">{emptyLabel}</p>
      )}
    </div>
  );
}

function StandingsCategoryRanks({
  categories,
  seasonCategories,
}: StandingsCategoryRanksProps) {
  const columns = seasonCategories.length
    ? resolveMatchupCategories(seasonCategories)
    : [];
  if (!columns.length || !categories.length)
    return <p className="text-xs text-slate-500">No category ranks yet.</p>;
  return (
    <div className="flex flex-col gap-2 [@container(min-width:36rem)]:flex-row [@container(min-width:36rem)]:gap-3">
      {groupMatchupCategories(columns).map((group) => (
        <section
          key={group.label}
          style={{ flexGrow: group.columns.length }}
          className="min-w-0 basis-0 border-slate-200 [&+section]:border-t [&+section]:pt-1.5 [@container(min-width:36rem)]:[&+section]:border-l [@container(min-width:36rem)]:[&+section]:border-t-0 [@container(min-width:36rem)]:[&+section]:pl-3 [@container(min-width:36rem)]:[&+section]:pt-0"
        >
          <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {group.label}
          </h5>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,3rem),1fr))] gap-x-2 gap-y-2">
            {group.columns.map(({ label, precision }) => {
              const category = categories.find((item) => item.label === label);
              const rank = category?.rank;
              const medal =
                rank === 1
                  ? "\u{1F947}"
                  : rank === 2
                    ? "\u{1F948}"
                    : rank === 3
                      ? "\u{1F949}"
                      : null;
              const count = category?.rankedTeams;
              const strength =
                rank && count ? (count - rank + 1) / count : null;
              return (
                <div key={label} className="min-w-0">
                  <dt className="text-[10px] font-bold text-slate-600">
                    {label}
                  </dt>
                  <dd
                    className={cn(
                      "flex items-center gap-0.5 text-sm font-semibold tabular-nums leading-5",
                      category?.isLast ? "text-rose-700" : "text-slate-950",
                    )}
                  >
                    {(medal ?? category?.isLast) && (
                      <span aria-hidden="true" className="text-xs">
                        {category?.isLast ? "\u{1F4A9}" : medal}
                      </span>
                    )}
                    <span className="sr-only">League rank </span>
                    {rank
                      ? (category?.isTied ? "T-" : "") + formatRank(rank)
                      : "\u2014"}
                    {category?.isLast && (
                      <span className="sr-only"> (last place)</span>
                    )}
                  </dd>
                  <dd className="pb-1 text-xs tabular-nums leading-4 text-slate-600">
                    <span className="sr-only">Season value </span>
                    {category?.value == null
                      ? "\u2014"
                      : formatStatValue(category.value, precision)}
                  </dd>
                  {strength != null && (
                    <dd
                      aria-hidden="true"
                      className="h-1 rounded-full bg-slate-200"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full",
                          strength >= 0.7
                            ? "bg-teal-600"
                            : strength <= 0.3
                              ? "bg-amber-600"
                              : "bg-sky-600",
                        )}
                        style={{ width: strength * 100 + "%" }}
                      />
                    </dd>
                  )}
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function StandingsTeamCard({
  seasonId,
  seasonCategories,
  teamId,
}: StandingsTeamCardProps) {
  const today = useLeagueToday();
  const { data: context, isLoading } = useStandingsTeamDetail({
    seasonId,
    teamId,
    today,
  });

  if (isLoading) {
    return (
      <div role="status" className="px-2 py-3 text-xs text-slate-500">
        Loading team details…
      </div>
    );
  }

  if (!context) {
    return (
      <p className="px-2 py-3 text-xs text-slate-500">
        Team details are unavailable.
      </p>
    );
  }

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-white px-2 py-1.5">
      <div className="grid grid-cols-3 divide-x divide-slate-200 [@container(min-width:24rem)]:grid-cols-5 [@container(min-width:42rem)]:grid-cols-7">
        <StandingsGameList
          title="Recent"
          games={context.previousGames}
          emptyLabel="None yet"
        />
        <StandingsGameList
          title="Current"
          games={context.currentGame ? [context.currentGame] : []}
          emptyLabel="No game"
        />
        <StandingsGameList
          title="Upcoming"
          games={context.upcomingGames}
          emptyLabel="None scheduled"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200 pt-1.5">
        <h4 className="mr-auto text-xs font-semibold text-slate-800">
          Season categories
        </h4>
        {isTopEight(context.powerRank) && (
          <span className="rounded bg-slate-800 px-1.5 text-[10px] font-semibold text-white">
            Power #{context.powerRank}
          </span>
        )}
        {context.awardRaces?.map((award) => (
          <span
            key={award}
            className="rounded bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-900"
            title={"Top four in the " + award + " race"}
          >
            <span aria-hidden="true">{"\u{1F3C6} "}</span>
            <span className="sr-only">Award race: </span>
            {award}
          </span>
        ))}
      </div>
      <StandingsCategoryRanks
        categories={context.categoryRanks}
        seasonCategories={seasonCategories}
      />
    </div>
  );
}
