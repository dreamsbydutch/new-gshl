"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, Search, X } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { TradeBlockIcon } from "@gshl-components/player/PlayerTradeBlockBadge";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import { useTradePartnerAssets } from "@gshl-hooks";
import { useTradeBuilder } from "@gshl-hooks/features/useTradeBuilder";
import type { MarketCapSeasonProjection } from "@gshl-lib/types/market-snapshot";
import type {
  TradeAsset,
  TradePartner,
  TradePartnerAssets,
  TradeSideSummary,
} from "@gshl-lib/types/trades";
import type { NHLTeam } from "@gshl-types";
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
import {
  formatContractTermLabel,
  isTradePick,
  isTradePlayer,
  playerSortOptions,
  positionGroups,
  tradeAssetId,
  tradePositionIndex,
} from "@gshl-utils/features/trade-block";
import { projectTradeCapImpact } from "@gshl-utils/features/team-market-snapshot";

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

export function TradeBuilderDialog({
  partners,
  viewerTeamName,
  viewerAssets,
  initialTarget,
  nhlTeams = [],
  ratingLookup,
  capSeasons,
  onClose,
}: {
  partners: readonly TradePartner[];
  viewerTeamName: string;
  viewerAssets: readonly TradeAsset[];
  initialTarget?: TradeAsset;
  nhlTeams?: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  capSeasons?: readonly MarketCapSeasonProjection[];
  onClose: () => void;
}) {
  const [partnerOwnerId, setPartnerOwnerId] = useState<string>(
    initialTarget?.ownerId ?? partners[0]?.ownerId ?? "",
  );
  const partnerQuery = useTradePartnerAssets(
    partnerOwnerId || null,
    Boolean(partnerOwnerId),
  );
  return (
    <TradeBuilderView
      partners={partners}
      viewerTeamName={viewerTeamName}
      viewerAssets={viewerAssets}
      partnerOwnerId={partnerOwnerId}
      onPartnerOwnerIdChange={setPartnerOwnerId}
      partnerData={partnerQuery.data}
      partnerLoading={partnerQuery.isLoading}
      initialTarget={initialTarget}
      nhlTeams={nhlTeams}
      ratingLookup={ratingLookup}
      capSeasons={capSeasons}
      onClose={onClose}
    />
  );
}

export function TradeBuilderView({
  partners,
  viewerTeamName,
  viewerAssets,
  partnerOwnerId,
  onPartnerOwnerIdChange,
  partnerData,
  partnerLoading = false,
  initialTarget,
  nhlTeams = [],
  ratingLookup,
  capSeasons,
  onClose,
}: {
  partners: readonly TradePartner[];
  viewerTeamName: string;
  viewerAssets: readonly TradeAsset[];
  partnerOwnerId: string;
  onPartnerOwnerIdChange: (ownerId: string) => void;
  partnerData?: TradePartnerAssets | null;
  partnerLoading?: boolean;
  initialTarget?: TradeAsset;
  nhlTeams?: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  capSeasons?: readonly MarketCapSeasonProjection[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const vm = useTradeBuilder({
    partners,
    viewerTeamName,
    viewerAssets,
    partnerOwnerId,
    onPartnerOwnerIdChange,
    partnerData,
    partnerLoading,
    initialTarget,
    ratingLookup,
  });
  const capImpact = capSeasons?.length
    ? projectTradeCapImpact({
        capSeasons,
        outgoingAssets: vm.viewerSelected,
        incomingAssets: vm.partnerSelected,
      })
    : [];

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const selectedIdsForActiveSide =
    vm.activeSide === "viewer" ? vm.viewerSelectedIds : vm.partnerSelectedIds;
  const anySelected =
    vm.viewerSelected.length > 0 || vm.partnerSelected.length > 0;

  return (
    <dialog
      ref={ref}
      aria-labelledby="trade-builder-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
    >
      <div className="flex max-h-[88dvh] flex-col text-sm">
        <header className="space-y-2.5 border-b px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowLeftRight
                size={18}
                className="text-slate-600"
                aria-hidden="true"
              />
              <h2 id="trade-builder-title" className="text-lg font-semibold">
                {vm.review ? "Review trade proposal" : "Trade builder"}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close trade builder"
              className="grid size-10 place-items-center rounded-lg hover:bg-slate-100"
              onClick={onClose}
            >
              <X size={19} />
            </button>
          </div>

          {!vm.review && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-slate-600">
                  <span className="shrink-0">Trade partner</span>
                  <select
                    aria-label="Trade partner"
                    value={vm.partnerOwnerId}
                    onChange={(event) => vm.selectPartner(event.target.value)}
                    className="h-9 min-w-0 flex-1 rounded-lg border bg-white px-2 text-sm font-medium text-slate-900"
                  >
                    {!partners.length && (
                      <option value="">No trade partners available</option>
                    )}
                    {partners.map((partner) => (
                      <option key={partner.ownerId} value={partner.ownerId}>
                        {partner.team.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    {
                      side: "viewer" as const,
                      heading: `You send (${vm.viewerTeamName})`,
                      assets: vm.viewerSelected,
                      summary: vm.viewerSummary,
                      tone: "border-slate-200 bg-slate-50/80",
                    },
                    {
                      side: "partner" as const,
                      heading: `You receive (${vm.partnerTeamName})`,
                      assets: vm.partnerSelected,
                      summary: vm.partnerSummary,
                      tone: "border-emerald-200 bg-emerald-50/50",
                    },
                  ] as const
                ).map((column) => (
                  <div
                    key={column.side}
                    className={`rounded-xl border px-2.5 py-2 ${column.tone}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-800">
                        {column.heading}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-600">
                        {formatSideSummary(column.summary)}
                      </span>
                    </div>
                    {column.assets.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {column.assets.map((asset) => {
                          const id = tradeAssetId(asset);
                          return (
                            <span
                              key={id}
                              className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                            >
                              <span className="truncate">{asset.fullName}</span>
                              <button
                                type="button"
                                aria-label={`Remove ${asset.fullName} from ${column.heading}`}
                                onClick={() => vm.removeAsset(column.side, id)}
                                className="grid size-4 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <X size={11} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {capImpact.length > 0 && (
                <div
                  aria-label="Projected cap impact"
                  className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] tabular-nums"
                >
                  {capImpact.map((season) => (
                    <div key={season.year} className="min-w-0">
                      <span className="font-semibold text-slate-700">
                        {season.label}:{" "}
                      </span>
                      <span
                        className={cn(
                          "font-semibold",
                          season.overCap
                            ? "text-rose-700"
                            : season.delta > 0
                              ? "text-emerald-700"
                              : "text-slate-900",
                        )}
                      >
                        {season.afterRemaining < 0
                          ? `-${formatMoney(Math.abs(season.afterRemaining))} over`
                          : `${formatMoney(season.afterRemaining)} free`}
                      </span>
                      {season.delta !== 0 && (
                        <span
                          className={cn(
                            "ml-1 text-[10px]",
                            season.delta > 0
                              ? "text-emerald-700"
                              : "text-amber-700",
                          )}
                        >
                          ({season.delta > 0 ? "+" : "-"}
                          {formatMoney(Math.abs(season.delta))})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div
                role="group"
                aria-label="Choose team to pick from"
                className="flex gap-1 rounded-xl bg-slate-100 p-1"
              >
                <button
                  type="button"
                  aria-pressed={vm.activeSide === "partner"}
                  onClick={() => vm.setActiveSide("partner")}
                  className="min-h-10 flex-1 truncate rounded-lg px-2 text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
                >
                  {vm.partnerTeamName} · {vm.partnerSelected.length} selected
                </button>
                <button
                  type="button"
                  aria-pressed={vm.activeSide === "viewer"}
                  onClick={() => vm.setActiveSide("viewer")}
                  className="min-h-10 flex-1 truncate rounded-lg px-2 text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
                >
                  {vm.viewerTeamName} (You) · {vm.viewerSelected.length}{" "}
                  selected
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Available assets"
                  className="flex gap-1 rounded-lg bg-slate-100 p-0.5"
                >
                  {(["players", "picks"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={vm.tab === key}
                      onClick={() => vm.setTab(key)}
                      className="min-h-9 rounded-md px-3 text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
                    >
                      {key === "players" ? "Players" : "Draft picks"} ·{" "}
                      {key === "players"
                        ? vm.activeCounts.players
                        : vm.activeCounts.picks}
                    </button>
                  ))}
                </div>
                <label className="flex min-h-9 min-w-[140px] flex-1 items-center gap-1.5 rounded-lg border bg-white px-2.5 text-slate-500">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search assets"
                    placeholder="Filter players or picks"
                    value={vm.search}
                    onChange={(event) => vm.setSearch(event.target.value)}
                    className="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-slate-900"
                  />
                </label>
                {vm.tab === "players" && (
                  <label className="flex shrink-0 items-center gap-1 text-xs text-slate-600">
                    Sort
                    <select
                      aria-label="Sort players"
                      value={vm.sort}
                      onChange={(event) =>
                        vm.setSort(
                          event.target.value as keyof typeof playerSortOptions,
                        )
                      }
                      className="h-9 rounded-lg border bg-white px-1.5 text-xs font-medium text-slate-900"
                    >
                      {Object.entries(playerSortOptions).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </>
          )}
        </header>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-4">
          {vm.review ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      title: `${vm.viewerTeamName} sends`,
                      assets: vm.viewerSelected,
                      summary: vm.viewerSummary,
                    },
                    {
                      title: `${vm.partnerTeamName} sends`,
                      assets: vm.partnerSelected,
                      summary: vm.partnerSummary,
                    },
                  ] as const
                ).map((side) => (
                  <div
                    key={side.title}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {side.title}
                      </h3>
                      <span className="text-xs tabular-nums text-slate-600">
                        {formatSideSummary(side.summary)}
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {side.assets.map((asset) => (
                        <li
                          key={tradeAssetId(asset)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                        >
                          <div className="flex items-center gap-1 font-medium text-slate-900">
                            {asset.fullName}
                            {isTradePlayer(asset) && asset.listingId && <TradeBlockIcon />}
                          </div>
                          {isTradePlayer(asset) && asset.isUnderContract && (
                            <div className="text-xs text-slate-600">
                              {asset.contractSalary != null &&
                              asset.contractSalary > 0
                                ? formatMoney(asset.contractSalary)
                                : "Signed"}{" "}
                              ·{" "}
                              {formatContractTermLabel(
                                asset.yearsRemaining,
                                asset.expiryStatus,
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Message (optional)
                <textarea
                  className="mt-1 w-full rounded-lg border p-2 text-sm text-slate-900"
                  rows={3}
                  maxLength={500}
                  placeholder="Add context or negotiation notes..."
                  value={vm.message}
                  onChange={(event) => vm.setMessage(event.target.value)}
                />
              </label>

              <p className="text-xs text-slate-500">
                Share this proposal with {vm.partnerTeamName}. Once agreed,
                submit through Yahoo and a commissioner will record the trade.
              </p>
            </div>
          ) : vm.activeSide === "partner" && vm.partnerLoading ? (
            <div aria-label="Loading partner assets" className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-14 w-full" />
              ))}
            </div>
          ) : !vm.partnerOwnerId ? (
            <p className="py-8 text-center text-slate-500">
              Choose a trade partner to start building a deal.
            </p>
          ) : !vm.visibleAssets.length ? (
            <p className="py-8 text-center text-slate-500">
              {vm.search.trim()
                ? "No assets match your search."
                : vm.tab === "players"
                  ? "No eligible players found for this team."
                  : "No available picks in the next two drafts."}
            </p>
          ) : (
            vm.visibleAssets.map((row, index) => {
              const id = tradeAssetId(row);
              const pressed = selectedIdsForActiveSide.includes(id);
              const prev = vm.visibleAssets[index - 1];
              const player = isTradePlayer(row) ? row : null;
              const outlook = player?.isUnderContract
                ? contractOutlook(player.yearsRemaining, player.expiryStatus)
                : undefined;
              const team =
                player && findNhlTeamByAbbreviation(nhlTeams, player.nhlTeam);
              const rating = player
                ? ratingLookup?.(
                    player.playerId,
                    player.nhlApiId,
                    player.fullName,
                  )
                : undefined;
              const tier = playerRatingTier(rating?.rank, rating?.group);

              return (
                <div key={id}>
                  {vm.tab === "players" &&
                    vm.sort === "position" &&
                    player &&
                    (!prev ||
                      !isTradePlayer(prev) ||
                      tradePositionIndex(prev) !==
                        tradePositionIndex(player)) && (
                      <h3 className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                        {positionGroups[tradePositionIndex(player)]}
                      </h3>
                    )}
                  {isTradePick(row) &&
                    (!prev ||
                      !isTradePick(prev) ||
                      prev.seasonId !== row.seasonId) && (
                      <h3 className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                        {row.draft}
                      </h3>
                    )}
                  <button
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => vm.toggleAsset(vm.activeSide, id)}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left hover:border-slate-400 aria-pressed:border-emerald-600 aria-pressed:ring-1 aria-pressed:ring-emerald-600",
                      outlook?.shade,
                    )}
                  >
                    <span
                      className={
                        "grid size-5 shrink-0 place-items-center rounded-md border " +
                        (pressed
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-slate-300 bg-white")
                      }
                    >
                      {pressed && <Check size={14} />}
                    </span>
                    {player && team && (
                      <NHLLogo
                        team={team}
                        size={24}
                        className="mx-0 shrink-0"
                      />
                    )}
                    <span className="min-w-0 flex-1 font-medium">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>{row.fullName}</span>
                        {player?.listingId && <TradeBlockIcon />}
                        {!player && row.listingId && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                            On block
                          </span>
                        )}
                      </span>
                      {player && (
                        <span className="block text-xs font-normal text-slate-500">
                          {player.nhlPos.join("/") || player.posGroup}
                          {!team && " · " + (player.nhlTeam.join("/") || "FA")}
                          {player.isUnderContract && (
                            <span className={outlook?.text}>
                              {" · "}
                              {player.contractSalary != null &&
                              player.contractSalary > 0
                                ? formatMoney(player.contractSalary)
                                : "Signed"}
                              {" · "}
                              {formatContractTermLabel(
                                player.yearsRemaining,
                                player.expiryStatus,
                              )}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    {player && (
                      <span
                        className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${tier?.class ?? getRosterRatingClass(null)}`}
                        title={tier?.range ?? "Season rating"}
                      >
                        {rating ? formatNumber(rating.value, 2) : "--"}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <footer className="space-y-2 border-t p-3">
          {vm.error && (
            <p role="alert" className="text-xs text-red-700">
              {vm.error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {vm.review ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => vm.setReview(false)}
              >
                Back
              </Button>
            ) : anySelected ? (
              <Button size="sm" variant="ghost" onClick={vm.clearDeal}>
                Clear deal
              </Button>
            ) : (
              <span className="text-xs text-slate-500">
                Select players or picks from both teams
              </span>
            )}

            {!vm.review ? (
              <Button
                size="sm"
                disabled={!vm.canReview}
                onClick={() => vm.setReview(true)}
              >
                Review deal
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!vm.proposal}
                  onClick={() => void vm.copyProposal()}
                >
                  {vm.copied ? "Copied" : "Copy proposal"}
                </Button>
                <WhatsAppShareButton
                  disabled={!vm.proposal}
                  message={vm.proposal}
                  label="WhatsApp"
                  path="/lockerroom?view=tradeBlock"
                />
              </div>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
