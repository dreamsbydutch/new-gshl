"use client";

import { useUfaMarketStats } from "@gshl-hooks/features/useUfaData";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type {
  MarketPositionSlot,
  UfaFreeAgentView,
  UfaMarketColumn,
  UfaMarketSort,
  UfaOverviewData,
} from "@gshl-types";
import { cn, formatNumber, formatMoney, formatUfaStat } from "@gshl-utils";
import { openMarketTable as t } from "@gshl-utils/features/open-market-table";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import {
  formatUfaStatLabel,
  projectUfaPreview,
  selectUfaMarket,
  ufaMarketStats,
} from "@gshl-utils/features/ufa-market";
import { toggleWaiverPosition } from "@gshl-utils/features/waivers";
import { UfaOfferForm } from "./UfaOfferForm";

export function UfaMarket({
  preview,
  statSeasons,
  players: candidates,
  owner,
  selectedPositions,
}: {
  players: UfaFreeAgentView[];
  statSeasons: UfaOverviewData["statSeasons"];
  owner: boolean;
  preview: boolean;
  selectedPositions?: readonly MarketPositionSlot[];
}) {
  const {
    rows: players,
    seasonId,
    selectSeason,
    isLoading,
  } = useUfaMarketStats(candidates, statSeasons);
  const [local, setLocal] = useState<MarketPositionSlot[]>([]);
  const positions = selectedPositions ?? local;
  const [search, setSearch] = useState("");
  const [affordable, setAffordable] = useState(true);
  const [limit, setLimit] = useState(50);
  const viewport = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const offerCell = useRef<HTMLTableCellElement>(null);
  useLayoutEffect(() => {
    const scroller = viewport.current;
    const cell = offerCell.current;
    const player = cell?.parentElement?.firstElementChild;
    if (
      !scroller ||
      !cell ||
      !player ||
      scroller.scrollWidth <= scroller.clientWidth
    )
      return;
    scroller.scrollLeft +=
      cell.getBoundingClientRect().left - player.getBoundingClientRect().right;
  }, [expanded]);
  const goalies = positions.includes("G");
  const stats = useMemo(() => ufaMarketStats(goalies), [goalies]);
  const [requested, setSort] = useState<UfaMarketSort>({
    key: "salary",
    ascending: false,
  });
  const columns = useMemo<UfaMarketColumn[]>(
    () => ["player", "salary", "overall", ...stats],
    [stats],
  );
  const sort: UfaMarketSort = useMemo(
    () =>
      columns.includes(requested.key)
        ? requested
        : { key: "salary", ascending: false },
    [columns, requested],
  );
  const rows = useMemo(
    () =>
      selectUfaMarket(
        preview && owner ? players.map(projectUfaPreview) : players,
        positions,
        search,
        owner && affordable,
        sort,
      ),
    [affordable, owner, players, positions, preview, search, sort],
  );
  return (
    <section aria-labelledby="ufa-heading" className="space-y-2">
      <header className="flex flex-wrap items-center gap-2">
        <h2 id="ufa-heading" className="text-sm font-semibold">
          Unrestricted free agents{" "}
          <span className="font-normal tabular-nums text-slate-500">
            {rows.length}
          </span>
        </h2>
        <div className="flex min-w-0 basis-full items-center divide-x rounded-lg border bg-white focus-within:border-slate-400 sm:ml-auto sm:max-w-md sm:flex-1 sm:basis-auto">
          <label className="flex min-w-0 flex-1 items-center gap-2 px-3 text-slate-500">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search UFAs by player or NHL team"
              placeholder="Player or NHL team"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(50);
              }}
            />
          </label>
          {owner && (
            <label className="flex items-center gap-1.5 px-3 text-xs font-medium">
              <input
                type="checkbox"
                checked={affordable}
                onChange={(e) => {
                  setAffordable(e.target.checked);
                  setLimit(50);
                }}
              />
              Fits my cap
            </label>
          )}
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-1">
        {statSeasons.length > 0 && (
          <label className="flex items-center gap-1 text-xs font-medium text-slate-600">
            NHL stats
            <select
              className="h-9 rounded-md border bg-white px-2 text-slate-900"
              value={seasonId}
              onChange={(e) => selectSeason(e.target.value)}
            >
              {statSeasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {isLoading && (
          <span role="status" className="text-xs text-slate-500">
            Loading stats...
          </span>
        )}
        {selectedPositions === undefined && (
          <div
            className="flex flex-wrap items-center gap-1"
            role="group"
            aria-label="Filter UFAs by position"
          >
            {(["Skaters", "C", "LW", "RW", "D", "G"] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={
                  slot === "Skaters"
                    ? positions.length === 0
                    : positions.includes(slot)
                }
                className="h-9 min-w-9 rounded-md border px-2 text-xs font-medium hover:bg-slate-100 aria-pressed:bg-slate-900 aria-pressed:text-white"
                onClick={() => {
                  setLimit(50);
                  setLocal(
                    slot === "Skaters" ? [] : toggleWaiverPosition(local, slot),
                  );
                }}
              >
                {slot}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-600 sm:ml-auto">
          Annual salary includes the 25% UFA premium. Teams have seven days to
          match the first offer.
        </p>
      </div>
      {!rows.length ? (
        <p role="status" className="border-y py-4 text-sm text-slate-600">
          No UFAs match these filters.
        </p>
      ) : (
        <div
          ref={viewport}
          className={cn(t.wrapper, "[container-type:inline-size]")}
        >
          <table
            aria-label="Available unrestricted free agents"
            className="w-full whitespace-nowrap text-center text-xs tabular-nums"
          >
            <thead className={t.thead}>
              <tr>
                {columns.map((key) => {
                  const active = sort.key === key;
                  const Icon = !active
                    ? ChevronsUpDown
                    : sort.ascending
                      ? ArrowUp
                      : ArrowDown;
                  return (
                    <th
                      scope="col"
                      key={key}
                      aria-sort={
                        !active
                          ? "none"
                          : sort.ascending
                            ? "ascending"
                            : "descending"
                      }
                      className={
                        key === "player"
                          ? cn(
                              t.th,
                              "sticky left-0 z-10 bg-slate-100 text-left",
                            )
                          : t.thBorder
                      }
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 uppercase"
                        onClick={() =>
                          setSort({
                            key,
                            ascending: active
                              ? !sort.ascending
                              : ["player", "GAA", "GA", "RBS"].includes(key),
                          })
                        }
                      >
                        {key === "overall"
                          ? "OVR"
                          : key === "player" || key === "salary"
                            ? key
                            : formatUfaStatLabel(key)}
                        <Icon size={12} aria-hidden="true" />
                      </button>
                    </th>
                  );
                })}
                {owner && (
                  <th scope="col" className={t.stickyTh}>
                    Offer
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((player) => {
                const open = owner && expanded === player.id;
                return (
                  <tr
                    key={player.id}
                    className="group border-t hover:bg-slate-50"
                  >
                    <th
                      scope="row"
                      className={cn(
                        t.td,
                        "sticky left-0 z-10 bg-white text-left group-hover:bg-slate-50",
                      )}
                    >
                      <div
                        className={cn(
                          t.playerName,
                          "w-28 whitespace-normal sm:w-44",
                        )}
                      >
                        <PlayerProfileTrigger
                          playerId={player.id}
                          name={player.fullName}
                        />
                      </div>
                      <div className={t.playerMeta}>
                        <NHLLogo
                          team={
                            player.nhlTeamLogoUrl
                              ? {
                                  name: player.nhlTeam,
                                  logoUrl: player.nhlTeamLogoUrl,
                                }
                              : undefined
                          }
                          size={t.nhlLogoSize}
                          className="mx-0"
                        />
                        {player.nhlTeam}{" "}
                        {player.displayPositions.join("/") ||
                          player.positionGroup}
                      </div>
                    </th>
                    <td className={cn(t.tdBorder, "font-semibold")}>
                      {formatMoney(player.salary)}
                    </td>
                    <td className={t.tdBorder}>
                      <span
                        className={cn(
                          t.ratingBadge,
                          playerRatingTier(player.overallRank)?.subtle,
                        )}
                      >
                        {player.overallRating
                          ? formatNumber(player.overallRating, 2)
                          : "\u2014"}
                      </span>
                    </td>
                    {open ? (
                      <td
                        ref={offerCell}
                        colSpan={stats.length}
                        className="whitespace-normal border-l border-slate-200 bg-slate-50 py-1.5 text-left"
                      >
                        <div className="sticky left-32 mx-2 w-[clamp(7rem,calc(100cqw-14rem),32rem)] max-w-full sm:left-52 sm:w-[clamp(7rem,calc(100cqw-19rem),32rem)]">
                          <UfaOfferForm
                            player={player}
                            preview={preview}
                            variant="inline"
                          />
                        </div>
                      </td>
                    ) : (
                      stats.map((key) => (
                        <td key={key} className={cn(t.tdBorder, t.statValue)}>
                          {formatUfaStat(player.stats, key)}
                        </td>
                      ))
                    )}
                    {owner && (
                      <td className={t.stickyTd}>
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-label={
                            (open ? "Close offer for " : "View offer for ") +
                            player.fullName
                          }
                          className="min-h-11 rounded-md border px-2 text-xs font-semibold enabled:hover:bg-slate-100"
                          onClick={() => setExpanded(open ? null : player.id)}
                        >
                          {open
                            ? "Close"
                            : player.existingOffer
                              ? "Submitted"
                              : player.canOffer
                                ? "Offer"
                                : player.affordableTerms.length
                                  ? "Pending"
                                  : "Over cap"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit && (
        <button
          type="button"
          className="mx-auto block min-h-11 rounded-md border px-4 text-sm font-semibold"
          onClick={() => setLimit(limit + 50)}
        >
          Load more UFAs
        </button>
      )}
    </section>
  );
}
