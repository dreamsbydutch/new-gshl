"use client";

import { useMemo } from "react";
import { ArrowDownWideNarrow, Plus, Search } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useNHLTeams, useToast } from "@gshl-hooks";
import { useWaiverPool } from "@gshl-hooks/features/useWaiverPool";
import type { GSHLTeam, NHLTeam } from "@gshl-types";
import type {
  WaiverPlayer,
  WaiverScheduleDay,
  WaiverSortKey,
} from "@gshl-lib/types/waivers";
import type { TradeRatingLookup } from "@gshl-lib/types/trades";
import { Button, Skeleton } from "@gshl-ui";
import {
  cn,
  findNhlTeamByAbbreviation,
  formatNumber,
  getPlayerNhlAbbreviation,
} from "@gshl-utils";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import {
  categories,
  categoryPeriods,
  goalieCategories,
  type indexCategories,
} from "@gshl-utils/features/roster-categories";
import {
  getWaiverSortOptions,
  waiverPositionFilters,
} from "@gshl-utils/features/waivers";

export function WaiverWire({
  currentTeam,
}: {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
}) {
  const { data: nhlTeams } = useNHLTeams();
  const { toast } = useToast();
  const vm = useWaiverPool(currentTeam.seasonId);

  if (vm.isLoading || !vm.data) {
    return (
      <div aria-label="Loading waivers" className="space-y-2">
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-14 w-full" />
        ))}
      </div>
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
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="waivers-heading" className="text-lg font-semibold">
          Waivers{" "}
          <span className="text-sm font-normal text-slate-500">
            {vm.filteredCount}
          </span>
        </h2>
        {vm.viewerTeamName && vm.canAdd && (
          <span className="text-xs text-slate-500">
            Adding to <strong className="text-slate-700">{vm.viewerTeamName}</strong>
          </span>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-white px-3 text-slate-500">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search available players"
            placeholder="Search available players"
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900"
            value={vm.search}
            onChange={(event) => vm.setSearch(event.target.value)}
          />
        </label>

        <label className="flex min-h-10 items-center gap-1 rounded-lg border bg-white px-2 text-xs font-medium text-slate-700">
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

        <label className="flex min-h-10 items-center gap-1 rounded-lg border bg-white px-2 text-xs font-medium text-slate-700">
          <ArrowDownWideNarrow size={15} aria-hidden="true" />
          <select
            aria-label="Sort available players"
            value={vm.sort}
            onChange={(event) => vm.setSort(event.target.value as WaiverSortKey)}
            className="h-10 bg-transparent"
          >
            {Object.entries(getWaiverSortOptions(vm.period)).map(
              ([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ),
            )}
          </select>
        </label>

        <div
          role="group"
          aria-label="Filter available players by position"
          className="flex w-full rounded-lg border bg-white p-0.5 sm:w-auto"
        >
          {waiverPositionFilters.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={vm.position === key}
              onClick={() => vm.setPosition(key)}
              className="min-h-10 flex-1 rounded-md px-1.5 text-xs font-medium aria-pressed:bg-slate-900 aria-pressed:text-white sm:px-3"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {vm.stats.error && (
        <p role="status" className="text-xs text-slate-600">
          NHL stats are unavailable.{" "}
          <button type="button" className="underline" onClick={vm.stats.retry}>
            Retry
          </button>
        </p>
      )}

      {vm.sort === "season" &&
      (vm.period === "season" ? vm.ratingsLoading : vm.stats.isLoading) &&
      vm.visiblePlayers.length > 0 ? (
        <p role="status" className="text-xs text-slate-500">
          Loading {categoryPeriods[vm.period].toLowerCase()} ratings…
        </p>
      ) : vm.visiblePlayers.length > 0 ? (
        <>
          <WaiverWireTable
            players={vm.visiblePlayers}
            nhlTeams={nhlTeams}
            lookup={vm.lookup}
            seasonRatings={vm.ratingLookup}
            scheduleDays={vm.scheduleDays}
            remainingByTeam={vm.remainingByTeam}
            periodLabel={categoryPeriods[vm.period]}
            isSeasonPeriod={vm.period === "season"}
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
            : "No unrostered players are currently available."}
        </p>
      )}
    </section>
  );
}

export function WaiverWireTable({
  players,
  nhlTeams,
  lookup,
  seasonRatings,
  scheduleDays = [],
  remainingByTeam,
  periodLabel = "Season",
  isSeasonPeriod = true,
  canAdd = false,
  viewerTeamName,
  addingPlayerId = null,
  busy = false,
  onAdd,
}: {
  players: readonly WaiverPlayer[];
  nhlTeams: NHLTeam[];
  lookup?: ReturnType<typeof indexCategories>;
  seasonRatings?: TradeRatingLookup;
  scheduleDays?: readonly WaiverScheduleDay[];
  remainingByTeam?: ReadonlyMap<string, number>;
  periodLabel?: string;
  isSeasonPeriod?: boolean;
  canAdd?: boolean;
  viewerTeamName?: string | null;
  addingPlayerId?: string | null;
  busy?: boolean;
  onAdd?: (player: WaiverPlayer) => void;
}) {
  const nhlTeamByAbbr = useMemo(
    () =>
      new Map(
        nhlTeams.map((team) => [team.abbr.trim().toUpperCase(), team] as const),
      ),
    [nhlTeams],
  );
  const showSchedule = scheduleDays.length > 0;

  return (
    <div className="overflow-x-auto rounded-xl border bg-white">
      <table className="w-full min-w-[780px] border-collapse text-left text-xs">
        <caption className="sr-only">
          Available waiver players with talent, performance stats, weekly
          schedule, and add actions
        </caption>
        <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
          <tr>
            <th scope="col" className="min-w-[205px] px-3 py-2.5">
              Player
            </th>
            <th scope="col" className="w-[92px] px-2 py-2.5 text-center">
              Talent
            </th>
            <th scope="col" className="min-w-[275px] px-2.5 py-2.5">
              Performance{" "}
              <span className="font-normal normal-case text-slate-500">
                · {periodLabel}
              </span>
            </th>
            {showSchedule && (
              <th scope="col" className="min-w-[215px] px-2.5 py-2">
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
                  <span className="min-w-[46px] shrink-0 text-right text-[10px] font-semibold normal-case text-slate-500">
                    Left
                  </span>
                </div>
              </th>
            )}
            <th
              scope="col"
              className="sticky right-0 z-10 w-14 border-l border-slate-200 bg-slate-100 px-2 py-2.5 text-center shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)]"
            >
              <span className="sr-only">Add</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {players.map((player) => {
            const goalie = player.posGroup === "G";
            const playerNhlAbbr = getPlayerNhlAbbreviation(
              player.nhlTeam,
            )?.toUpperCase();
            const talentTier = playerRatingTier(player.overallRank, "overall");
            const metric = seasonRatings?.(
              player.playerId,
              player.nhlApiId,
              player.fullName,
            );
            const perfScore =
              metric?.value ?? (isSeasonPeriod ? player.seasonRating : null);
            const perfTier = playerRatingTier(
              metric?.rank ?? (isSeasonPeriod ? player.seasonRank : null),
              metric?.group ??
                (player.posGroup === "F" ||
                player.posGroup === "D" ||
                player.posGroup === "G"
                  ? player.posGroup
                  : "overall"),
            );
            const values = lookup?.(
              player.nhlApiId,
              player.fullName,
              playerNhlAbbr,
              goalie,
            );
            const gamesLeft = playerNhlAbbr
              ? (remainingByTeam?.get(playerNhlAbbr) ?? 0)
              : null;
            const isAddingThis = addingPlayerId === player.playerId;

            return (
              <tr key={player.playerId} className="group hover:bg-slate-50">
                <td className="px-3 py-2.5 align-middle">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold leading-5 text-slate-900">
                      <PlayerProfileTrigger
                        playerId={player.playerId}
                        name={player.fullName}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-xs leading-4 text-slate-600">
                      <NHLLogo
                        team={findNhlTeamByAbbreviation(
                          nhlTeams,
                          player.nhlTeam,
                        )}
                        size={16}
                        className="mx-0"
                      />
                      <span className="font-medium">
                        {player.nhlPos.join("/") || player.posGroup}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="border-l border-slate-100 px-2 py-2.5 text-center align-middle tabular-nums">
                  <div className="inline-flex flex-col items-center gap-0.5">
                    <span
                      title={
                        talentTier?.range
                          ? `Overall talent · ${talentTier.range}`
                          : "Overall rating"
                      }
                      className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${talentTier?.class ?? "bg-slate-100 text-slate-800"}`}
                    >
                      {player.overallRating != null
                        ? formatNumber(player.overallRating, 2)
                        : "--"}
                    </span>
                    {player.overallRank != null && (
                      <span className="text-[11px] text-slate-500">
                        #{player.overallRank}
                      </span>
                    )}
                  </div>
                </td>
                <td className="border-l border-slate-100 px-2.5 py-2.5 align-middle">
                  <div className="flex items-center gap-3">
                    <span
                      title="Performance rating"
                      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${perfTier?.class ?? "bg-slate-100 text-slate-800"}`}
                    >
                      {perfScore != null ? formatNumber(perfScore, 2) : "--"}
                    </span>
                    <dl className="grid flex-1 grid-cols-7 gap-1 text-center tabular-nums leading-tight">
                      {(goalie ? goalieCategories : categories).map(
                        (label, index) => {
                          const n = values?.[index];
                          return (
                            <div key={label}>
                              <dt className="text-[10px] font-medium text-slate-500">
                                {label}
                              </dt>
                              <dd className="whitespace-nowrap text-xs font-semibold text-slate-800">
                                {n == null
                                  ? "–"
                                  : label === "GAA"
                                    ? n.toFixed(2)
                                    : label === "SV%"
                                      ? n.toFixed(3).replace(/^0/, "")
                                      : label === "TOI"
                                        ? Math.round(n / 60)
                                        : n}
                              </dd>
                            </div>
                          );
                        },
                      )}
                    </dl>
                  </div>
                </td>
                {showSchedule && (
                  <td className="border-l border-slate-100 px-2.5 py-2 align-middle">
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
                                "flex h-6 items-center justify-center rounded",
                                day.past && "opacity-30",
                                day.today && "bg-sky-100",
                              )}
                            >
                              {opponentTeam ? (
                                <NHLLogo
                                  team={opponentTeam}
                                  size={16}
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
                    </div>
                  </td>
                )}
                <td className="sticky right-0 z-10 border-l border-slate-200 bg-white px-2 py-2 text-center align-middle shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)] group-hover:bg-slate-50">
                  {canAdd && onAdd ? (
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
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
