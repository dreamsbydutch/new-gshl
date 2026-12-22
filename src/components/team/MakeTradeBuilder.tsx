"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  RotateCcw,
  Search,
  Send,
  X,
} from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import {
  useNHLTeams,
  useToast,
  useTradePartnerAssets,
  useTradeProposals,
} from "@gshl-hooks";
import { TradeProposalsTray } from "./TradeProposalsTray";
import { useTeamMarketSnapshot } from "@gshl-hooks/features/useTeamMarketSnapshot";
import { useTradeBlockBoard } from "@gshl-hooks/features/useTradeBlockBoard";
import { useTradeBuilder } from "@gshl-hooks/features/useTradeBuilder";
import type {
  MarketCapSeasonProjection,
  TradeCapImpactSeason,
} from "@gshl-lib/types/market-snapshot";
import type {
  TradeAsset,
  TradePartner,
  TradePickAsset,
  TradePlayerAsset,
  TradeProposalItem,
  TradeSideSummary,
} from "@gshl-lib/types/trades";
import type { GSHLTeam, NHLTeam, Season } from "@gshl-types";
import { Button, Skeleton } from "@gshl-ui";
import {
  cn,
  findNhlTeamByAbbreviation,
  formatMoney,
  formatNumber,
  getRosterRatingClass,
} from "@gshl-utils";
import { contractOutlook } from "@gshl-utils/features/contract-outlook";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import type { indexRosterRatings } from "@gshl-utils/features/roster-categories";
import { projectTradeCapImpact } from "@gshl-utils/features/team-market-snapshot";
import {
  filterTradeAssets,
  formatContractTermLabel,
  isTradePick,
  isTradePlayer,
  playerSortOptions,
  sortTradePlayers,
  tradeAssetId,
} from "@gshl-utils/features/trade-block";

function formatSideSummary(summary: TradeSideSummary): string {
  if (!summary.totalCount) return "No assets selected";
  const parts: string[] = [];
  if (summary.playerCount) {
    parts.push(
      `${summary.playerCount} ${summary.playerCount === 1 ? "player" : "players"}`,
    );
  }
  if (summary.pickCount) {
    parts.push(
      `${summary.pickCount} ${summary.pickCount === 1 ? "pick" : "picks"}`,
    );
  }
  if (summary.totalSalary > 0) {
    parts.push(formatMoney(summary.totalSalary));
  }
  return parts.join(" · ");
}

function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}$${m >= 10 ? m.toFixed(1) : m.toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function buildCapProjectionDisplay(
  capSeasons: readonly MarketCapSeasonProjection[] | undefined,
  outgoingAssets: readonly TradeAsset[],
  incomingAssets: readonly TradeAsset[],
): TradeCapImpactSeason[] {
  if (!capSeasons?.length) return [];
  const projected = projectTradeCapImpact({
    capSeasons,
    outgoingAssets,
    incomingAssets,
  });
  if (projected.length > 0) return projected;
  return capSeasons.map((season) => ({
    year: season.year,
    label: season.label,
    beforeRemaining: season.remaining,
    afterRemaining: season.remaining,
    delta: 0,
    overCap: season.overCap,
  }));
}

function CapImpactRow({
  teamLabel,
  seasons,
  isLoading,
}: {
  teamLabel: string;
  seasons: readonly TradeCapImpactSeason[];
  isLoading?: boolean;
}) {
  if (isLoading && !seasons.length) {
    return (
      <div className="mt-2 flex gap-2">
        <Skeleton className="h-6 flex-1" />
        <Skeleton className="h-6 flex-1" />
        <Skeleton className="h-6 flex-1" />
      </div>
    );
  }
  if (!seasons.length) return null;

  const hasOverCap = seasons.some((s) => s.overCap);
  return (
    <div className="mt-2 border-t border-slate-200/80 pt-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{teamLabel} cap room</span>
        {hasOverCap && (
          <span className="inline-flex items-center gap-0.5 text-rose-700">
            <AlertTriangle size={11} aria-hidden="true" />
            Over cap
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5 text-[11px] tabular-nums">
        {seasons.map((season) => (
          <div
            key={season.year}
            className={cn(
              "rounded-md border px-2 py-1",
              season.overCap
                ? "border-rose-200 bg-rose-50/80"
                : season.delta !== 0
                  ? "border-slate-200 bg-white"
                  : "border-slate-200/70 bg-white/70",
            )}
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[10px] font-medium text-slate-500">
                {season.label}
              </span>
              {season.delta !== 0 && (
                <span
                  className={cn(
                    "text-[10px] font-semibold",
                    season.delta > 0 ? "text-emerald-700" : "text-amber-700",
                  )}
                >
                  {season.delta > 0 ? "+" : "-"}
                  {formatCompactMoney(Math.abs(season.delta))}
                </span>
              )}
            </div>
            <div
              className={cn(
                "font-semibold",
                season.overCap ? "text-rose-700" : "text-slate-900",
              )}
            >
              {season.afterRemaining < 0
                ? `${formatCompactMoney(season.afterRemaining)} over`
                : formatCompactMoney(season.afterRemaining)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TeamTradeColumn({
  title,
  logoUrl,
  assets,
  selectedIds,
  onToggle,
  nhlTeams,
  ratingLookup,
  isLoading = false,
  emptyPartnerMessage,
  partnerSelect,
}: {
  title: string;
  logoUrl?: string | null;
  assets: readonly TradeAsset[];
  selectedIds: readonly string[];
  onToggle: (id: string) => void;
  nhlTeams: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  isLoading?: boolean;
  emptyPartnerMessage?: string;
  partnerSelect?: {
    partners: readonly TradePartner[];
    value: string;
    onChange: (ownerId: string) => void;
  };
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<keyof typeof playerSortOptions>("overall");
  const [playersOpen, setPlayersOpen] = useState(true);
  const [picksOpen, setPicksOpen] = useState(true);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const { allPlayers, allPicks, visiblePlayers, visiblePicks } = useMemo(() => {
    const players = assets.filter(isTradePlayer);
    const picks = assets.filter(isTradePick);
    const filteredPlayers = sortTradePlayers(
      filterTradeAssets(players, { query: search, group: "all" }),
      sort,
      ratingLookup,
    );
    const filteredPicks = filterTradeAssets(picks, {
      query: search,
      group: "pick",
    });
    return {
      allPlayers: players,
      allPicks: picks,
      visiblePlayers: filteredPlayers,
      visiblePicks: filteredPicks,
    };
  }, [assets, ratingLookup, search, sort]);

  const selectedPlayerCount = allPlayers.filter((p) =>
    selectedSet.has(tradeAssetId(p)),
  ).length;
  const selectedPickCount = allPicks.filter((p) =>
    selectedSet.has(tradeAssetId(p)),
  ).length;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Column Header */}
      <div className="space-y-2 border-b border-slate-200 bg-slate-50/80 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {logoUrl && (
              <Image
                src={logoUrl}
                alt=""
                width={24}
                height={24}
                className="size-6 shrink-0 object-contain"
              />
            )}
            {partnerSelect ? (
              <select
                aria-label="Select trade partner"
                value={partnerSelect.value}
                onChange={(event) => partnerSelect.onChange(event.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-900"
              >
                {!partnerSelect.partners.length && (
                  <option value="">No trade partners available</option>
                )}
                {partnerSelect.partners.map((partner) => (
                  <option key={partner.ownerId} value={partner.ownerId}>
                    {partner.team.name}
                  </option>
                ))}
              </select>
            ) : (
              <h3 className="truncate text-sm font-semibold text-slate-900">
                {title}
              </h3>
            )}
          </div>
          <span className="shrink-0 rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
            {selectedIds.length} selected
          </span>
        </div>

        {/* Search + Sort */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-8 min-w-[140px] flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-slate-500">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              aria-label={`Filter ${title} assets`}
              placeholder="Search players or picks..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 bg-transparent py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
          <select
            aria-label={`Sort ${title} players`}
            value={sort}
            onChange={(event) =>
              setSort(event.target.value as keyof typeof playerSortOptions)
            }
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
          >
            {Object.entries(playerSortOptions).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Body */}
      {isLoading ? (
        <div aria-label={`Loading ${title} assets`} className="space-y-2 p-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-12 w-full" />
          ))}
        </div>
      ) : emptyPartnerMessage ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">
          {emptyPartnerMessage}
        </p>
      ) : (
        <div className="divide-y divide-slate-200">
          {/* Collapsible Players Section */}
          <div>
            <button
              type="button"
              aria-expanded={playersOpen}
              onClick={() => setPlayersOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-2 bg-slate-50/50 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100/80"
            >
              <span className="inline-flex items-center gap-1.5">
                {playersOpen ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
                <span>Players</span>
                <span className="font-normal tabular-nums text-slate-500">
                  ({visiblePlayers.length}
                  {search.trim() ? ` / ${allPlayers.length}` : ""})
                </span>
              </span>
              {selectedPlayerCount > 0 && (
                <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {selectedPlayerCount} picked
                </span>
              )}
            </button>

            {playersOpen && (
              <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto overscroll-contain">
                {visiblePlayers.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-400">
                    {search.trim()
                      ? "No players match your search."
                      : "No eligible players found."}
                  </p>
                ) : (
                  visiblePlayers.map((player) => (
                    <PlayerPickRow
                      key={tradeAssetId(player)}
                      player={player}
                      selected={selectedSet.has(tradeAssetId(player))}
                      onToggle={() => onToggle(tradeAssetId(player))}
                      nhlTeams={nhlTeams}
                      ratingLookup={ratingLookup}
                    />
                  ))
                )}
              </div>
            )}
          </div>

          {/* Collapsible Draft Picks Section */}
          <div>
            <button
              type="button"
              aria-expanded={picksOpen}
              onClick={() => setPicksOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-2 bg-slate-50/50 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100/80"
            >
              <span className="inline-flex items-center gap-1.5">
                {picksOpen ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
                <span>Draft Picks</span>
                <span className="font-normal tabular-nums text-slate-500">
                  ({visiblePicks.length}
                  {search.trim() ? ` / ${allPicks.length}` : ""})
                </span>
              </span>
              {selectedPickCount > 0 && (
                <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {selectedPickCount} picked
                </span>
              )}
            </button>

            {picksOpen && (
              <div className="max-h-[260px] divide-y divide-slate-100 overflow-y-auto overscroll-contain">
                {visiblePicks.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-400">
                    {search.trim()
                      ? "No draft picks match your search."
                      : "No available draft picks."}
                  </p>
                ) : (
                  visiblePicks.map((pick) => (
                    <DraftPickRow
                      key={tradeAssetId(pick)}
                      pick={pick}
                      selected={selectedSet.has(tradeAssetId(pick))}
                      onToggle={() => onToggle(tradeAssetId(pick))}
                    />
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerPickRow({
  player,
  selected,
  onToggle,
  nhlTeams,
  ratingLookup,
}: {
  player: TradePlayerAsset;
  selected: boolean;
  onToggle: () => void;
  nhlTeams: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
}) {
  const nhlTeam = findNhlTeamByAbbreviation(nhlTeams, player.nhlTeam);
  const tier = playerRatingTier(player.overallRank, "overall");
  const seasonRatingEntry = ratingLookup?.(
    player.playerId,
    player.nhlApiId,
    player.fullName,
  );
  const seasonRating = seasonRatingEntry?.value ?? null;
  const outlook = player.isUnderContract
    ? contractOutlook(player.yearsRemaining, player.expiryStatus)
    : undefined;
  const capAmount = player.capHit ?? player.contractSalary ?? 0;

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors",
        selected
          ? "bg-slate-900/[0.06] hover:bg-slate-900/[0.09]"
          : "hover:bg-slate-50",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded border",
            selected
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 bg-white",
          )}
        >
          {selected && <Check size={11} strokeWidth={3} />}
        </span>

        {nhlTeam && (
          <NHLLogo team={nhlTeam} size={18} className="shrink-0" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
              {player.fullName}
            </span>
            {player.listingId && (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.25 text-[10px] font-semibold text-amber-800">
                Block
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span>{player.nhlPos.join("/") || player.posGroup}</span>
            {player.isUnderContract && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.25 text-[10px] font-semibold tabular-nums",
                  outlook
                    ? `${outlook.shade} ${outlook.border} ${outlook.text}`
                    : "border-emerald-200 bg-emerald-50 text-emerald-800",
                )}
              >
                {capAmount > 0 ? formatCompactMoney(capAmount) : "Signed"} ·{" "}
                {formatContractTermLabel(
                  player.yearsRemaining,
                  player.expiryStatus,
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
        {player.overallRating != null && (
          <span
            title="Overall talent rating"
            className={cn(
              "rounded border border-slate-200/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800",
              tier?.subtle ?? "bg-slate-50",
            )}
          >
            {formatNumber(player.overallRating, 1)}
          </span>
        )}
        {seasonRating != null && (
          <span
            title="Season performance rating"
            className={cn(
              "hidden rounded px-1.5 py-0.5 text-[11px] font-semibold sm:inline-block",
              getRosterRatingClass(seasonRating),
            )}
          >
            {formatNumber(seasonRating, 1)}
          </span>
        )}
      </div>
    </button>
  );
}

function DraftPickRow({
  pick,
  selected,
  onToggle,
}: {
  pick: TradePickAsset;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors",
        selected
          ? "bg-slate-900/[0.06] hover:bg-slate-900/[0.09]"
          : "hover:bg-slate-50",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded border",
            selected
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 bg-white",
          )}
        >
          {selected && <Check size={11} strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
              {pick.fullName}
            </span>
            {pick.listingId && (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.25 text-[10px] font-semibold text-amber-800">
                Block
              </span>
            )}
          </div>
          {pick.note && (
            <p className="truncate text-[11px] text-slate-500">{pick.note}</p>
          )}
        </div>
      </div>
      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
        Rd {pick.round}
      </span>
    </button>
  );
}

function TradePackagePanel({
  teamName,
  logoUrl,
  assets,
  summary,
  capSeasons,
  capLoading,
  nhlTeams,
  ratingLookup,
  tone,
  onRemove,
}: {
  teamName: string;
  logoUrl?: string | null;
  assets: readonly TradeAsset[];
  summary: TradeSideSummary;
  capSeasons: readonly TradeCapImpactSeason[];
  capLoading?: boolean;
  nhlTeams: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  tone: "viewer" | "partner";
  onRemove: (id: string) => void;
}) {
  const selectedPlayers = assets.filter(isTradePlayer);
  const talentValues = selectedPlayers
    .map((p) => p.overallRating)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const seasonValues = selectedPlayers
    .map((p) => ratingLookup?.(p.playerId, p.nhlApiId, p.fullName)?.value ?? null)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const avgTalent = talentValues.length
    ? talentValues.reduce((sum, v) => sum + v, 0) / talentValues.length
    : null;
  const avgSeason = seasonValues.length
    ? seasonValues.reduce((sum, v) => sum + v, 0) / seasonValues.length
    : null;

  return (
    <div
      className={cn(
        "flex flex-col rounded-xl border p-3",
        tone === "partner"
          ? "border-emerald-200/80 bg-emerald-50/40"
          : "border-slate-200 bg-slate-50/70",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {logoUrl && (
            <Image
              src={logoUrl}
              alt=""
              width={22}
              height={22}
              className="size-5 shrink-0 object-contain"
            />
          )}
          <span className="truncate text-sm font-semibold text-slate-900">
            {teamName} sends
          </span>
        </div>
        <span className="shrink-0 text-xs font-medium tabular-nums text-slate-600">
          {formatSideSummary(summary)}
        </span>
      </div>

      {assets.length > 0 ? (
        <div className="mt-2.5 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {selectedPlayers.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_56px_56px_28px] items-center gap-1.5 border-b border-slate-200 bg-slate-100/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <span>Asset</span>
              <span className="text-center">Talent</span>
              <span className="text-center">Season</span>
              <span className="sr-only">Remove</span>
            </div>
          )}
          <ul className="divide-y divide-slate-200">
            {assets.map((asset) => {
              const id = tradeAssetId(asset);
              if (isTradePlayer(asset)) {
                const nhlTeam = findNhlTeamByAbbreviation(
                  nhlTeams,
                  asset.nhlTeam,
                );
                const tier = playerRatingTier(asset.overallRank, "overall");
                const seasonRating =
                  ratingLookup?.(asset.playerId, asset.nhlApiId, asset.fullName)
                    ?.value ?? null;
                const outlook = asset.isUnderContract
                  ? contractOutlook(asset.yearsRemaining, asset.expiryStatus)
                  : undefined;
                const capAmount = asset.capHit ?? asset.contractSalary ?? 0;

                return (
                  <li
                    key={id}
                    className="grid grid-cols-[minmax(0,1fr)_56px_56px_28px] items-center gap-1.5 px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {nhlTeam && (
                        <NHLLogo
                          team={nhlTeam}
                          size={20}
                          className="mx-0 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold leading-snug text-slate-900">
                          <PlayerProfileTrigger
                            playerId={asset.playerId}
                            name={asset.fullName}
                          />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                          <span className="font-medium">
                            {asset.nhlPos.join("/") || asset.posGroup}
                          </span>
                          {asset.isUnderContract && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded border px-1.5 py-0.25 text-[10px] font-semibold tabular-nums",
                                outlook
                                  ? `${outlook.shade} ${outlook.border} ${outlook.text}`
                                  : "border-emerald-200 bg-emerald-50 text-emerald-800",
                              )}
                            >
                              {capAmount > 0
                                ? formatCompactMoney(capAmount)
                                : "Signed"}{" "}
                              ·{" "}
                              {formatContractTermLabel(
                                asset.yearsRemaining,
                                asset.expiryStatus,
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-center tabular-nums">
                      <span
                        title="Overall talent rating"
                        className={cn(
                          "rounded px-1.5 py-0.5 text-xs font-semibold text-slate-900",
                          tier?.class ?? "bg-slate-100 text-slate-800",
                        )}
                      >
                        {asset.overallRating != null
                          ? formatNumber(asset.overallRating, 1)
                          : "–"}
                      </span>
                      {asset.overallRank != null && (
                        <span className="text-[10px] text-slate-500">
                          #{asset.overallRank}
                        </span>
                      )}
                    </div>

                    <div className="flex justify-center tabular-nums">
                      <span
                        title="Season performance rating"
                        className={cn(
                          "rounded px-1.5 py-0.5 text-xs font-semibold",
                          seasonRating != null
                            ? getRosterRatingClass(seasonRating)
                            : "bg-slate-100 text-slate-500",
                        )}
                      >
                        {seasonRating != null
                          ? formatNumber(seasonRating, 1)
                          : "–"}
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${asset.fullName}`}
                      onClick={() => onRemove(id)}
                      className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <X size={14} />
                    </button>
                  </li>
                );
              }

              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      Rd {asset.round}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {asset.fullName}
                      </div>
                      {asset.note && (
                        <div className="truncate text-[11px] text-slate-500">
                          {asset.note}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${asset.fullName}`}
                    onClick={() => onRemove(id)}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
          {(avgTalent != null || avgSeason != null) && (
            <div className="grid grid-cols-[minmax(0,1fr)_56px_56px_28px] items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold tabular-nums text-slate-700">
              <span>Player avg ({selectedPlayers.length})</span>
              <span className="text-center">
                {avgTalent != null ? formatNumber(avgTalent, 1) : "–"}
              </span>
              <span className="text-center">
                {avgSeason != null ? formatNumber(avgSeason, 1) : "–"}
              </span>
              <span />
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2.5 rounded-lg border border-dashed border-slate-300 bg-white/60 px-3 py-5 text-center text-xs text-slate-400">
          Select players or draft picks from {teamName} below.
        </div>
      )}

      <div className="mt-auto">
        <CapImpactRow
          teamLabel={teamName}
          seasons={capSeasons}
          isLoading={capLoading}
        />
      </div>
    </div>
  );
}

export function MakeTradeBuilder({
  currentTeam,
  seasons,
  baseSeason,
  viewerCapSeasons,
  initialTarget,
}: {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  seasons: readonly Season[];
  baseSeason?: Season | null;
  viewerCapSeasons?: readonly MarketCapSeasonProjection[];
  initialTarget?: TradeAsset | null;
}) {
  const { data: nhlTeams = [] } = useNHLTeams();
  const { toast } = useToast();
  const proposalsQuery = useTradeProposals(true);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const { market, ratingLookup, candidates, partners, viewer, viewerTeam } =
    useTradeBlockBoard(currentTeam.seasonId, true);

  const defaultPartnerId = useMemo(() => {
    if (initialTarget?.ownerId) {
      return initialTarget.ownerId;
    }
    if (
      currentTeam.ownerId &&
      currentTeam.ownerId !== viewer &&
      partners.some((p) => p.ownerId === currentTeam.ownerId)
    ) {
      return currentTeam.ownerId;
    }
    return partners[0]?.ownerId ?? "";
  }, [currentTeam.ownerId, initialTarget?.ownerId, partners, viewer]);

  const [partnerOwnerId, setPartnerOwnerId] = useState<string>(
    initialTarget?.ownerId ?? "",
  );

  useEffect(() => {
    if (!partnerOwnerId && defaultPartnerId) {
      setPartnerOwnerId(defaultPartnerId);
    }
  }, [defaultPartnerId, partnerOwnerId]);

  const partnerQuery = useTradePartnerAssets(
    partnerOwnerId || null,
    Boolean(partnerOwnerId),
  );

  // If the signed-in user is viewing another team's locker room, fetch the signed-in user's own cap projections
  const viewerSnapshotQuery = useTeamMarketSnapshot({
    ownerId: viewer ?? undefined,
    seasons,
    baseSeason,
    enabled: Boolean(viewer && viewer !== currentTeam.ownerId),
  });
  const resolvedViewerCapSeasons =
    viewer && viewer !== currentTeam.ownerId
      ? viewerSnapshotQuery.snapshot?.capSeasons
      : viewerCapSeasons;

  const partnerSnapshotQuery = useTeamMarketSnapshot({
    ownerId: partnerOwnerId || undefined,
    seasons,
    baseSeason,
    enabled: Boolean(partnerOwnerId),
  });

  const viewerTeamName = viewerTeam?.name ?? currentTeam.name ?? "Your team";
  const vm = useTradeBuilder({
    partners,
    viewerTeamName,
    viewerAssets: candidates,
    partnerOwnerId,
    onPartnerOwnerIdChange: setPartnerOwnerId,
    partnerData: partnerQuery.data,
    partnerLoading: partnerQuery.isLoading,
    initialTarget: initialTarget ?? undefined,
    ratingLookup,
  });

  const viewerCapImpact = useMemo(
    () =>
      buildCapProjectionDisplay(
        resolvedViewerCapSeasons,
        vm.viewerSelected,
        vm.partnerSelected,
      ),
    [resolvedViewerCapSeasons, vm.partnerSelected, vm.viewerSelected],
  );
  const partnerCapImpact = useMemo(
    () =>
      buildCapProjectionDisplay(
        partnerSnapshotQuery.snapshot?.capSeasons,
        vm.partnerSelected,
        vm.viewerSelected,
      ),
    [
      partnerSnapshotQuery.snapshot?.capSeasons,
      vm.partnerSelected,
      vm.viewerSelected,
    ],
  );

  if (!market.data) {
    return (
      <div aria-label="Loading trade builder" className="space-y-3">
        <Skeleton className="h-28 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const activePartner = partners.find((p) => p.ownerId === partnerOwnerId);
  const anySelected =
    vm.viewerSelected.length > 0 || vm.partnerSelected.length > 0;
  const capViolations = [
    ...viewerCapImpact
      .filter((s) => s.overCap && s.delta < 0)
      .map((s) => `${vm.viewerTeamName} over cap in ${s.label}`),
    ...partnerCapImpact
      .filter((s) => s.overCap && s.delta < 0)
      .map((s) => `${vm.partnerTeamName} over cap in ${s.label}`),
  ];

  async function handleSendProposal() {
    if (!vm.canReview || !partnerOwnerId || capViolations.length > 0) return;
    setSubmitError("");
    try {
      await proposalsQuery.propose.mutateAsync({
        recipientOwnerId: partnerOwnerId,
        proposerPlayerIds: vm.viewerSelected
          .filter(isTradePlayer)
          .map((p) => p.playerId),
        recipientPlayerIds: vm.partnerSelected
          .filter(isTradePlayer)
          .map((p) => p.playerId),
        proposerPickIds: vm.viewerSelected
          .filter(isTradePick)
          .map((p) => p.pickId),
        recipientPickIds: vm.partnerSelected
          .filter(isTradePick)
          .map((p) => p.pickId),
        note: vm.message,
      });
      vm.clearDeal();
      toast({
        title: "Trade offer sent",
        description: `${vm.partnerTeamName} has been notified to review your proposal.`,
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not send trade offer.",
      );
    }
  }

  async function handleAcceptProposal(proposal: TradeProposalItem) {
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.accept.mutateAsync({ proposalId: proposal.id });
      toast({
        title: "Trade accepted & processed",
        description: `Rosters, contracts, and draft picks with ${proposal.proposerTeamName} have been updated.`,
      });
    } catch (error) {
      toast({
        title: "Could not complete trade",
        description:
          error instanceof Error ? error.message : "Trade validation failed.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  async function handleDeclineProposal(proposal: TradeProposalItem) {
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.decline.mutateAsync({ proposalId: proposal.id });
      toast({
        title: "Trade offer declined",
        description: `${proposal.proposerTeamName} has been notified.`,
      });
    } catch (error) {
      toast({
        title: "Could not decline offer",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  async function handleCancelProposal(proposal: TradeProposalItem) {
    setBusyProposalId(proposal.id);
    try {
      await proposalsQuery.cancel.mutateAsync({ proposalId: proposal.id });
      toast({
        title: "Trade offer cancelled",
      });
    } catch (error) {
      toast({
        title: "Could not cancel offer",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyProposalId(null);
    }
  }

  function handleCounterProposal(proposal: TradeProposalItem) {
    vm.loadDeal({
      partnerOwnerId: proposal.proposerOwnerId,
      viewerAssetIds: [
        ...proposal.recipientPlayerIds,
        ...proposal.recipientPickIds,
      ],
      partnerAssetIds: [
        ...proposal.proposerPlayerIds,
        ...proposal.proposerPickIds,
      ],
    });
    toast({
      title: "Counter-offer loaded",
      description: `Adjust players or picks below and send a counter to ${proposal.proposerTeamName}.`,
    });
  }

  return (
    <section aria-label="Make a trade" className="space-y-4">
      <TradeProposalsTray
        incoming={proposalsQuery.data?.incoming ?? []}
        outgoing={proposalsQuery.data?.outgoing ?? []}
        recent={proposalsQuery.data?.recent ?? []}
        busyProposalId={busyProposalId}
        onAccept={handleAcceptProposal}
        onDecline={handleDeclineProposal}
        onCancel={handleCancelProposal}
        onCounter={handleCounterProposal}
      />

      {/* Deal Summary & Cap Implications */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight
              size={18}
              className="text-slate-600"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900">
              Trade Builder
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {anySelected && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSubmitError("");
                  vm.clearDeal();
                }}
                className="gap-1"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Clear
              </Button>
            )}
            {vm.canReview && (
              <Button
                type="button"
                size="sm"
                disabled={capViolations.length > 0}
                onClick={() => {
                  setSubmitError("");
                  vm.setReview(!vm.review);
                }}
                className="gap-1.5"
              >
                <Send size={13} aria-hidden="true" />
                {vm.review ? "Hide send panel" : "Review & send offer"}
              </Button>
            )}
          </div>
        </div>

        {capViolations.length > 0 && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
          >
            <AlertTriangle
              size={15}
              className="mt-0.5 shrink-0 text-rose-700"
              aria-hidden="true"
            />
            <div>
              Cannot submit over-cap trade (Rule 7): {capViolations.join(" · ")}
              .
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <TradePackagePanel
            teamName={vm.viewerTeamName}
            logoUrl={viewerTeam?.logoUrl}
            assets={vm.viewerSelected}
            summary={vm.viewerSummary}
            capSeasons={viewerCapImpact}
            capLoading={viewerSnapshotQuery.isLoading}
            nhlTeams={nhlTeams}
            ratingLookup={ratingLookup}
            tone="viewer"
            onRemove={(id) => vm.removeAsset("viewer", id)}
          />
          <TradePackagePanel
            teamName={vm.partnerTeamName}
            logoUrl={
              partnerQuery.data?.team.logoUrl ?? activePartner?.team.logoUrl
            }
            assets={vm.partnerSelected}
            summary={vm.partnerSummary}
            capSeasons={partnerCapImpact}
            capLoading={partnerSnapshotQuery.isLoading}
            nhlTeams={nhlTeams}
            ratingLookup={ratingLookup}
            tone="partner"
            onRemove={(id) => vm.removeAsset("partner", id)}
          />
        </div>

        {/* Inline Proposal & Send Panel */}
        {vm.review && vm.canReview && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="block text-xs font-medium text-slate-700">
              Message to {vm.partnerTeamName} (optional)
              <textarea
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900"
                rows={2}
                maxLength={500}
                placeholder="Add context or negotiation notes..."
                value={vm.message}
                onChange={(event) => vm.setMessage(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Sends an instant notification to {vm.partnerTeamName}. If
                accepted, rosters, contracts, and draft picks process
                automatically.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    proposalsQuery.propose.isPending || capViolations.length > 0
                  }
                  onClick={() => void handleSendProposal()}
                  className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  <Send size={13} aria-hidden="true" />
                  {proposalsQuery.propose.isPending
                    ? "Sending…"
                    : `Send offer to ${vm.partnerTeamName}`}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void vm.copyProposal()}
                  className="gap-1.5"
                >
                  <Copy size={13} aria-hidden="true" />
                  {vm.copied ? "Copied" : "Copy text"}
                </Button>
                <WhatsAppShareButton message={vm.proposal} />
              </div>
            </div>
            {(submitError || vm.error) && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {submitError || vm.error}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Side-by-Side Team Pickers */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <TeamTradeColumn
          title={`${vm.viewerTeamName} (You)`}
          logoUrl={viewerTeam?.logoUrl}
          assets={candidates}
          selectedIds={vm.viewerSelectedIds}
          onToggle={(id) => vm.toggleAsset("viewer", id)}
          nhlTeams={nhlTeams}
          ratingLookup={ratingLookup}
        />

        <TeamTradeColumn
          title={vm.partnerTeamName}
          logoUrl={partnerQuery.data?.team.logoUrl ?? activePartner?.team.logoUrl}
          assets={vm.partnerAssets}
          selectedIds={vm.partnerSelectedIds}
          onToggle={(id) => vm.toggleAsset("partner", id)}
          nhlTeams={nhlTeams}
          ratingLookup={ratingLookup}
          isLoading={partnerQuery.isLoading}
          emptyPartnerMessage={
            !partnerOwnerId
              ? "Choose a trade partner above to view their roster and draft picks."
              : undefined
          }
          partnerSelect={{
            partners,
            value: partnerOwnerId,
            onChange: vm.selectPartner,
          }}
        />
      </div>
    </section>
  );
}
