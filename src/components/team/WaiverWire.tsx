"use client";

import { RATING_NAMES } from "@gshl-utils/domain/rating-names";
import { displayPositions } from "@gshl-utils/domain/player-positions";
import { marketPolicy } from "@gshl-lib/config/market";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Plus, Search } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useNHLTeams, useToast } from "@gshl-hooks";
import { useWaiverPool } from "@gshl-hooks/features/useWaiverPool";
import type {
  GSHLTeam,
  MarketPositionSlot,
  NHLTeam,
  TradeRatingLookup,
  WaiverPlayer,
  WaiverScheduleDay,
  WaiverSortKey,
  WaiverSortProps,
  WaiverStat,
} from "@gshl-types";
import { Button, Skeleton } from "@gshl-ui";
import { cn, formatNumber, getPlayerNhlAbbreviation } from "@gshl-utils";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import { openMarketTable as t } from "@gshl-utils/features/open-market-table";
import {
  categoryPeriods,
  formatCategoryStat,
  type indexCategories,
} from "@gshl-utils/features/roster-categories";
import { waiverStats } from "@gshl-utils/features/waivers";

export function WaiverWire({
  currentTeam,
  selectedPositions,
}: {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  selectedPositions?: readonly MarketPositionSlot[];
}) {
  const { data: nhlTeams } = useNHLTeams();
  const { toast } = useToast();
  const vm = useWaiverPool(currentTeam.seasonId, selectedPositions);

  if (vm.isLoading) {
    return (
      <div aria-label="Loading waivers" className="space-y-2">
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  if (!vm.data) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">
        Waivers are currently unavailable. Refresh or sign in again to retry.
      </p>
    );
  }

  async function handleAdd(player: WaiverPlayer) {
    if (!vm.canAdd || vm.waivers.addPlayer.isPending) return;
    vm.setAddingPlayerId(player.playerId);
    try {
      const result = await vm.waivers.addPlayer.mutateAsync({
        seasonId: currentTeam.seasonId,
        playerId: player.playerId,
      });
      toast({
        title: "Player added",
        description: `${result.fullName} added to ${result.teamName}.`,
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not add player",
        description:
          error instanceof Error
            ? error.message
            : "Refresh waivers and try again.",
      });
    } finally {
      vm.setAddingPlayerId(null);
    }
  }

  return (
    <section
      aria-labelledby="waivers-heading"
      className="w-full min-w-0 space-y-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 id="waivers-heading" className="text-sm font-semibold">
          Waivers{" "}
          <span className="font-normal tabular-nums text-slate-500">
            {vm.filteredCount}
          </span>
        </h2>
        {marketPolicy.usesYahoo() && (
          <span className="text-xs text-slate-500">
            Claim players on Yahoo Fantasy.
          </span>
        )}
        {vm.viewerTeamName && vm.canAdd && (
          <span className="ml-auto text-xs text-slate-500">
            Adding to {vm.viewerTeamName}
          </span>
        )}
        <div className="flex min-w-0 basis-full items-center divide-x rounded-lg border bg-white focus-within:border-slate-400 sm:ml-auto sm:max-w-md sm:flex-1 sm:basis-auto">
          <label className="flex min-w-0 flex-1 items-center gap-2 px-3 text-slate-500">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search available players"
              placeholder="Player or team"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900"
              value={vm.search}
              onChange={(event) => vm.setSearch(event.target.value)}
            />
          </label>

          <label className="flex items-center px-2 text-xs font-medium text-slate-700">
            <select
              aria-label="Stats time window"
              value={vm.period}
              onChange={(event) =>
                vm.setPeriod(event.target.value as keyof typeof categoryPeriods)
              }
              className="h-10 bg-transparent"
            >
              {Object.entries(categoryPeriods).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {vm.stats.error && (
        <p role="status" className="text-xs text-slate-600">
          NHL stats are unavailable.{" "}
          <button type="button" className="underline" onClick={vm.stats.retry}>
            Retry
          </button>
        </p>
      )}

      {vm.sort.key === "season" &&
      (vm.period === "season" ? vm.ratingsLoading : vm.stats.isLoading) &&
      vm.visiblePlayers.length > 0 ? (
        <p role="status" className="text-xs text-slate-500">
          Loading {categoryPeriods[vm.period].toLowerCase()} ratings…
        </p>
      ) : vm.visiblePlayers.length > 0 ? (
        <>
          <WaiverWireTable
            players={vm.visiblePlayers}
            sort={vm.sort}
            onSort={vm.setSort}
            columns={vm.columns}
            nhlTeams={nhlTeams}
            lookup={vm.lookup}
            seasonRatings={vm.ratingLookup}
            scheduleDays={vm.scheduleDays}
            remainingByTeam={vm.remainingByTeam}
            periodLabel={categoryPeriods[vm.period]}
            canAdd={vm.canAdd}
            viewerTeamName={vm.viewerTeamName}
            addingPlayerId={vm.addingPlayerId}
            busy={vm.waivers.addPlayer.isPending}
            onAdd={(player) => void handleAdd(player)}
          />
          {vm.hasMore && (
            <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-500">
              <span>
                Showing {vm.visiblePlayers.length} of {vm.filteredCount} players
              </span>
              <Button size="sm" variant="outline" onClick={vm.loadMore}>
                Show more
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
          {vm.totalCount
            ? "No available players match these filters."
            : !vm.data.viewerTeamId
              ? "Waivers are currently closed."
              : "No unrostered players are currently available."}
        </p>
      )}
    </section>
  );
}

function SortHeader({
  sort,
  onSort,
  column,
  label,
  className,
}: WaiverSortProps & {
  column: WaiverSortKey;
  label: string;
  className?: string;
}) {
  const active = sort.key === column;
  const Icon = !active
    ? ChevronsUpDown
    : sort.direction === "ascending"
      ? ArrowUp
      : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? sort.direction : undefined}
      className={cn(
        "border-l border-slate-200",
        className,
        active && "bg-sky-100 text-sky-900",
      )}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "flex min-h-11 w-full items-center justify-center gap-0.5 whitespace-nowrap px-1.5 uppercase hover:bg-slate-200 focus-visible:outline-offset-[-2px]",
          column === "name" && "justify-start pl-2",
        )}
      >
        {label}
        <Icon
          size={12}
          aria-hidden="true"
          className={active ? "" : "text-slate-400"}
        />
      </button>
    </th>
  );
}

export function WaiverWireTable({
  sort,
  onSort,
  columns,
  players,
  nhlTeams,
  lookup,
  seasonRatings,
  scheduleDays = [],
  remainingByTeam,
  periodLabel = "Season",
  canAdd = false,
  viewerTeamName,
  addingPlayerId = null,
  busy = false,
  onAdd,
}: {
  columns: readonly WaiverStat[];
  players: readonly WaiverPlayer[];
  nhlTeams: NHLTeam[];
  lookup?: ReturnType<typeof indexCategories>;
  seasonRatings?: TradeRatingLookup;
  scheduleDays?: readonly WaiverScheduleDay[];
  remainingByTeam?: ReadonlyMap<string, number>;
  periodLabel?: string;
  canAdd?: boolean;
  viewerTeamName?: string | null;
  addingPlayerId?: string | null;
  busy?: boolean;
  onAdd?: (player: WaiverPlayer) => void;
} & WaiverSortProps) {
  const nhlTeamByAbbr = useMemo(
    () =>
      new Map(
        nhlTeams.map((team) => [team.abbr.trim().toUpperCase(), team] as const),
      ),
    [nhlTeams],
  );
  const sorting = { sort, onSort };
  const showSchedule = scheduleDays.length > 0;
  const scrollArea = useRef<HTMLDivElement>(null);
  const [compactNames, setCompactNames] = useState(false);

  useEffect(() => {
    const root = scrollArea.current;
    // The header keeps scrolling even when the player cells become sticky.
    const header = root?.querySelector("thead th");
    if (!root || !header || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setCompactNames(!entry.isIntersecting);
      },
      { root },
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={scrollArea} className={t.wrapper}>
      <table className="w-full min-w-[740px] border-collapse text-left text-xs">
        <caption className="sr-only">
          Available waiver players with Overall, Period Grade, stats, weekly
          schedule, and add actions
        </caption>
        <thead className={t.thead}>
          <tr>
            <SortHeader
              {...sorting}
              column="name"
              label="Player"
              className="min-w-[124px] border-l-0 bg-slate-100 sm:sticky sm:left-0 sm:z-10 sm:min-w-[170px]"
            />
            <SortHeader {...sorting} column="overall" label={RATING_NAMES.overall.label} />
            <SortHeader {...sorting} column="season" label="Period Grade" />
            {columns.map((column) => (
              <SortHeader
                key={column}
                {...sorting}
                column={column}
                label={column}
              />
            ))}
            {showSchedule && (
              <SortHeader {...sorting} column="games" label="Games left" />
            )}
            {showSchedule && (
              <th scope="col" className={`min-w-[215px] ${t.thBorder}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-7 gap-0.5 text-center tabular-nums">
                    {scheduleDays.map((day) => (
                      <span
                        key={day.date}
                        title={day.date}
                        className={cn(
                          "flex flex-col items-center rounded py-0.5 leading-tight",
                          day.past && "opacity-40",
                          day.today && "bg-sky-100 font-bold text-slate-950",
                        )}
                      >
                        <span className="text-[9px] font-medium">
                          {day.weekday}
                        </span>
                        <span className="text-[10px] font-semibold">
                          {day.dayNumber}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </th>
            )}
            {canAdd && (
              <th scope="col" className={`w-12 sm:w-14 ${t.stickyTh}`}>
                <span className="sr-only">Add</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 max-sm:[&_td:not(:first-child)]:pt-3.5">
          {players.map((player) => {
            const playerNhlAbbr = getPlayerNhlAbbreviation(
              player.nhlTeam,
            )?.toUpperCase();
            const talentTier = playerRatingTier(player.currentRank, "overall");
            const metric = seasonRatings?.(
              player.playerId,
              player.nhlApiId,
              player.fullName,
            );
            const perfScore = metric?.value;
            const perfTier = metric
              ? playerRatingTier(metric.rank, metric.group)
              : undefined;
            const stat = waiverStats(player, lookup);
            const gamesLeft = playerNhlAbbr
              ? (remainingByTeam?.get(playerNhlAbbr) ?? 0)
              : null;
            const isAddingThis = addingPlayerId === player.playerId;

            return (
              <tr key={player.playerId} className="group hover:bg-slate-50">
                <td
                  className={cn(
                    t.td,
                    "sm:sticky sm:left-0 sm:z-10 sm:bg-white sm:shadow-[2px_0_3px_-2px_#94a3b8] sm:group-hover:bg-slate-50",
                    compactNames &&
                      "max-sm:pointer-events-none max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:bg-transparent",
                  )}
                >
                  <div className="min-w-0">
                    <div className={t.playerName}>
                      <PlayerProfileTrigger
                        playerId={player.playerId}
                        name={player.fullName}
                      >
                        <span
                          className={
                            compactNames ? "max-sm:invisible" : undefined
                          }
                        >
                          {player.fullName}
                        </span>
                        {compactNames && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-auto absolute left-1 top-0.5 max-w-[calc(100%-0.5rem)] truncate text-[9px] font-semibold leading-[11px] text-slate-600 sm:hidden"
                          >
                            {player.fullName}
                          </span>
                        )}
                      </PlayerProfileTrigger>
                    </div>
                    <div
                      className={cn(
                        t.playerMeta,
                        compactNames && "max-sm:invisible",
                      )}
                    >
                      <NHLLogo
                        team={
                          playerNhlAbbr
                            ? nhlTeamByAbbr.get(playerNhlAbbr)
                            : undefined
                        }
                        size={t.nhlLogoSize}
                        className="mx-0"
                      />
                      <span className="font-medium">
                        {displayPositions(player).join("/") || player.posGroup}
                      </span>
                    </div>
                  </div>
                </td>
                <td className={`${t.tdBorder} text-center tabular-nums`}>
                  <div className="inline-flex flex-col items-center gap-0.5">
                    <span
                      title={
                        talentTier?.range
                          ? `Overall talent · ${talentTier.range}`
                          : RATING_NAMES.overall.description
                      }
                      className={`${t.ratingBadge} ${talentTier?.class ?? "bg-slate-100 text-slate-800"}`}
                    >
                      {player.currentRating != null
                        ? formatNumber(player.currentRating, 2)
                        : "--"}
                    </span>
                    {player.currentRank != null && (
                      <span className={t.rankLabel}>#{player.currentRank}</span>
                    )}
                  </div>
                </td>
                <td className={t.tdBorder}>
                  <div className="flex justify-center">
                    <span
                      title={
                        perfTier?.range
                          ? `${periodLabel} grade · ${perfTier.range}`
                          : `${periodLabel} grade`
                      }
                      className={`${t.perfBlock} ${perfTier ? `${perfTier.accent} ${perfTier.subtle}` : "border-slate-300 bg-slate-50"}`}
                    >
                      <span className="text-[11px] font-bold text-slate-900 sm:text-xs">
                        {perfScore != null ? formatNumber(perfScore, 2) : "--"}
                      </span>
                    </span>
                  </div>
                </td>
                {columns.map((column) => {
                  const n = stat(column);
                  return (
                    <td
                      key={column}
                      className={cn(
                        "border-l border-slate-100 px-1.5 text-center tabular-nums",
                        t.statValue,
                        sort.key === column && "bg-sky-50",
                        n == null && "text-slate-300",
                      )}
                    >
                      {formatCategoryStat(column, n)}
                    </td>
                  );
                })}
                {showSchedule && (
                  <td className={t.tdBorder}>
                    <span
                      title="Games remaining this week"
                      className={cn(
                        "min-w-[46px] shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums",
                        gamesLeft != null && gamesLeft >= 3
                          ? "bg-emerald-100 text-emerald-800"
                          : gamesLeft != null && gamesLeft > 0
                            ? "bg-slate-100 text-slate-700"
                            : "text-slate-400",
                      )}
                    >
                      {gamesLeft != null ? `${gamesLeft} gp` : "–"}
                    </span>
                  </td>
                )}
                {showSchedule && (
                  <td className={t.tdBorder}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid flex-1 grid-cols-7 gap-0.5">
                        {scheduleDays.map((day) => {
                          const opponent = playerNhlAbbr
                            ? day.opponents.get(playerNhlAbbr)
                            : undefined;
                          const opponentTeam = opponent
                            ? nhlTeamByAbbr.get(opponent)
                            : undefined;
                          const label = `${day.date} · ${opponent ?? "No game"}`;
                          return (
                            <span
                              key={day.date}
                              title={label}
                              aria-label={label}
                              aria-current={day.today ? "date" : undefined}
                              className={cn(
                                "flex h-5 items-center justify-center rounded sm:h-6",
                                day.past && "opacity-30",
                                day.today && "bg-sky-100",
                              )}
                            >
                              {opponentTeam ? (
                                <NHLLogo
                                  team={opponentTeam}
                                  size={t.nhlLogoSize}
                                  className="mx-0"
                                />
                              ) : opponent ? (
                                <span className="text-[10px] font-semibold text-slate-700">
                                  {opponent}
                                </span>
                              ) : (
                                <span className="text-slate-300">·</span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </td>
                )}
                {canAdd && onAdd && (
                  <td className={`${t.stickyTd} text-center`}>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      disabled={busy}
                      title={
                        viewerTeamName
                          ? `Add ${player.fullName} to ${viewerTeamName}`
                          : `Add ${player.fullName}`
                      }
                      aria-label={
                        viewerTeamName
                          ? `Add ${player.fullName} to ${viewerTeamName}`
                          : `Add ${player.fullName}`
                      }
                      onClick={() => onAdd(player)}
                      className="mx-auto size-8"
                    >
                      {isAddingThis ? (
                        <span className="text-xs font-semibold">…</span>
                      ) : (
                        <Plus size={16} aria-hidden="true" />
                      )}
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
