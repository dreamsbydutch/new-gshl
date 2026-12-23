"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type {
  MarketPositionGroup,
  MarketPositionSlot,
  TeamMarketSnapshotData,
} from "@gshl-lib/types/market-snapshot";
import { Skeleton } from "@gshl-ui";
import { cn, formatMoney, formatNumber } from "@gshl-utils";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";

const POSITION_STATUS_STYLES: Record<
  MarketPositionGroup["status"],
  { bar: string; bg: string; text: string; label: string }
> = {
  strong: {
    bar: "bg-emerald-500",
    bg: "bg-emerald-50/40 hover:bg-emerald-50/80",
    text: "text-emerald-700",
    label: "Strong",
  },
  solid: {
    bar: "bg-yellow-400",
    bg: "bg-yellow-50/30 hover:bg-yellow-50/70",
    text: "text-slate-600",
    label: "Solid",
  },
  thin: {
    bar: "bg-amber-500",
    bg: "bg-amber-50/40 hover:bg-amber-50/80",
    text: "text-amber-700",
    label: "Thin",
  },
  hole: {
    bar: "bg-rose-500",
    bg: "bg-rose-50/50 hover:bg-rose-50/90",
    text: "text-rose-700",
    label: "Need",
  },
};

function formatCompactMoney(amount: number): string {
  if (amount === 0) return "$0";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}${formatMoney(abs)}`;
}

export function TeamMarketSnapshot({
  snapshot,
  isLoading,
  teamName,
  selectedPositions,
  onTogglePosition,
  onClearPositions,
}: {
  snapshot: TeamMarketSnapshotData | null;
  isLoading?: boolean;
  teamName?: string | null;
  selectedPositions?: readonly MarketPositionSlot[];
  onTogglePosition?: (slot: MarketPositionSlot) => void;
  onClearPositions?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (isLoading) {
    return <Skeleton className="mb-3 h-20 w-full rounded-xl" />;
  }
  if (!snapshot) return null;

  const hasPositionFilter = Boolean(selectedPositions?.length);

  return (
    <section
      aria-label={
        teamName
          ? `${teamName} cap and roster snapshot`
          : "Team cap and roster snapshot"
      }
      className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white text-xs shadow-xs"
    >
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Cap space &amp; positional strength
          </span>
          {hasPositionFilter && selectedPositions && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
              <span>{selectedPositions.join(", ")}</span>
              {onClearPositions && (
                <button
                  type="button"
                  onClick={onClearPositions}
                  aria-label="Clear position filters"
                  className="ml-0.5 text-white/80 hover:text-white"
                >
                  ×
                </button>
              )}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600 hover:text-slate-950"
        >
          {expanded ? "Hide details" : "Details"}
          {expanded ? (
            <ChevronUp size={13} aria-hidden="true" />
          ) : (
            <ChevronDown size={13} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Unified 2-band layout: 3-season cap strip + 5-column position grid */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
        {/* Multi-year Cap & Signed Counts */}
        <div className="grid grid-cols-3 divide-x divide-slate-100">
          {snapshot.capSeasons.map((season) => {
            const barColor = season.overCap
              ? "bg-rose-500"
              : season.utilizationPct >= 85
                ? "bg-amber-500"
                : "bg-emerald-500";
            return (
              <div
                key={season.year}
                className="min-w-0 px-2.5 py-2"
                title={`${season.label}: ${formatMoney(season.committed)} committed (${season.signedCount} signed)`}
              >
                <div className="flex items-baseline justify-between gap-1 leading-none">
                  <span className="text-[11px] font-semibold text-slate-600">
                    {season.label}
                  </span>
                  <span className="text-[10px] tabular-nums text-slate-400">
                    {season.signedCount} signed
                  </span>
                </div>
                <div
                  className={cn(
                    "mt-1 flex items-baseline gap-1 tabular-nums leading-none",
                    season.overCap ? "text-rose-700" : "text-slate-900",
                  )}
                >
                  <span className="text-sm font-bold">
                    {formatCompactMoney(season.remaining)}
                  </span>
                  <span className="text-[10px] font-medium text-slate-500">
                    {season.overCap ? "over" : "free"}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${season.utilizationPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Equal-width 5-Column Positional Strength Bar */}
        <div
          role="group"
          aria-label="Filter market by position"
          className="grid grid-cols-5 divide-x divide-slate-100"
        >
          {snapshot.positions.map((pos) => {
            const style = POSITION_STATUS_STYLES[pos.status];
            const isSelected = Boolean(selectedPositions?.includes(pos.slot));
            const interactive = Boolean(onTogglePosition);
            const title = `${pos.label}: ${style.label} · ${pos.playerCount} rostered (target ${pos.targetStarters})${pos.starterAvgRating != null ? ` · starter avg ${formatNumber(pos.starterAvgRating, 1)}` : ""}${interactive ? " · Click to toggle filter" : ""}`;

            const inner = (
              <>
                <div className="flex w-full flex-col items-center px-1 py-2">
                  <span
                    className={cn(
                      "text-[10px] font-bold uppercase tracking-wide leading-none",
                      isSelected ? "text-white/80" : "text-slate-500",
                    )}
                  >
                    {pos.slot}
                  </span>
                  <span
                    className={cn(
                      "mt-1 text-sm font-bold tabular-nums leading-none",
                      isSelected ? "text-white" : "text-slate-900",
                    )}
                  >
                    {pos.starterAvgRating != null
                      ? Math.round(pos.starterAvgRating)
                      : "–"}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 text-[10px] font-medium tabular-nums leading-none",
                      isSelected ? "text-white/75" : style.text,
                    )}
                  >
                    {pos.playerCount}{" "}
                    <span className="hidden sm:inline">ply</span>
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className={cn(
                    "h-1 w-full",
                    isSelected ? "bg-slate-900" : style.bar,
                  )}
                />
              </>
            );

            if (interactive) {
              return (
                <button
                  key={pos.slot}
                  type="button"
                  aria-pressed={isSelected}
                  title={title}
                  onClick={() => onTogglePosition?.(pos.slot)}
                  className={cn(
                    "flex flex-col justify-between text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900",
                    isSelected
                      ? "bg-slate-900 text-white"
                      : cn(
                          style.bg,
                          hasPositionFilter && "opacity-55 hover:opacity-100",
                        ),
                  )}
                >
                  {inner}
                </button>
              );
            }
            return (
              <div
                key={pos.slot}
                title={title}
                className={cn("flex flex-col justify-between text-center", style.bg)}
              >
                {inner}
              </div>
            );
          })}
        </div>
      </div>

      {/* Expandable Details Drawer */}
      {expanded && (
        <div className="grid gap-3 border-t border-slate-200 bg-slate-50/50 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-[11px] tabular-nums">
              <thead className="bg-slate-100 text-[10px] uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-2 py-1.5">
                    Season
                  </th>
                  <th scope="col" className="px-2 py-1.5 text-right">
                    Active
                  </th>
                  <th scope="col" className="px-2 py-1.5 text-right">
                    Buyout
                  </th>
                  <th scope="col" className="px-2 py-1.5 text-right">
                    Free
                  </th>
                  <th scope="col" className="px-2 py-1.5 text-right">
                    Signed
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshot.capSeasons.map((season) => (
                  <tr key={season.year}>
                    <td className="px-2 py-1 font-semibold text-slate-800">
                      {season.label}
                    </td>
                    <td className="px-2 py-1 text-right text-slate-700">
                      {season.activeCap > 0
                        ? formatCompactMoney(season.activeCap)
                        : "–"}
                    </td>
                    <td className="px-2 py-1 text-right text-slate-500">
                      {season.buyoutCap > 0
                        ? formatCompactMoney(season.buyoutCap)
                        : "–"}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1 text-right font-semibold",
                        season.overCap ? "text-rose-700" : "text-emerald-800",
                      )}
                    >
                      {formatCompactMoney(season.remaining)}
                    </td>
                    <td className="px-2 py-1 text-right text-slate-600">
                      {season.signedCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {snapshot.positions.map((pos) => (
              <div
                key={pos.slot}
                className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-x-2 px-2.5 py-2 text-[11px]"
              >
                <span className="pt-0.5 font-bold text-slate-700">
                  {pos.slot}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pos.players.length > 0 ? (
                    pos.players.map((player) => {
                      const tier = playerRatingTier(
                        player.overallRank,
                        "overall",
                      );
                      return (
                        <span
                          key={player.id}
                          className={cn(
                            "inline-flex items-center gap-1 rounded border border-slate-200/80 px-1.5 py-0.5 text-[11px]",
                            tier?.subtle ?? "bg-slate-50",
                          )}
                        >
                          <PlayerProfileTrigger
                            playerId={player.id}
                            name={player.fullName}
                          />
                          <span className="font-semibold tabular-nums text-slate-700">
                            {player.overallRating != null
                              ? Math.round(player.overallRating)
                              : "–"}
                          </span>
                          {player.isUnderContract && (
                            <span
                              title={
                                player.expiryStatus
                                  ? `Signed (${player.expiryStatus})`
                                  : "Under contract"
                              }
                              className="text-[10px] font-bold text-emerald-700"
                            >
                              $
                            </span>
                          )}
                        </span>
                      );
                    })
                  ) : (
                    <span className="pt-0.5 text-slate-400">
                      No rostered players
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
