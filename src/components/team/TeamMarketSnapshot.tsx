"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type {
  MarketPositionGroup,
  TeamMarketSnapshotData,
} from "@gshl-lib/types/market-snapshot";
import { Skeleton } from "@gshl-ui";
import { cn, formatMoney, formatNumber } from "@gshl-utils";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";

const POSITION_STATUS_STYLES: Record<
  MarketPositionGroup["status"],
  { pill: string; dot: string; label: string }
> = {
  strong: {
    pill: "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80",
    dot: "bg-emerald-500",
    label: "Strong",
  },
  solid: {
    pill: "border-yellow-200 bg-yellow-50/80 text-slate-900 hover:bg-yellow-100/70",
    dot: "bg-yellow-500",
    label: "Solid",
  },
  thin: {
    pill: "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100/80",
    dot: "bg-amber-500",
    label: "Thin",
  },
  hole: {
    pill: "border-rose-200 bg-rose-50 text-rose-950 hover:bg-rose-100/80",
    dot: "bg-rose-500",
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
  activeFilterGroup,
  onSelectFilterGroup,
}: {
  snapshot: TeamMarketSnapshotData | null;
  isLoading?: boolean;
  teamName?: string | null;
  activeFilterGroup?: "all" | "F" | "D" | "G";
  onSelectFilterGroup?: (group: "all" | "F" | "D" | "G") => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (isLoading) {
    return <Skeleton className="mb-3 h-14 w-full rounded-xl" />;
  }
  if (!snapshot) return null;

  return (
    <section
      aria-label={
        teamName
          ? `${teamName} cap and roster snapshot`
          : "Team cap and roster snapshot"
      }
      className="mb-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs"
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Multi-year Cap & Signed Counts */}
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-2">
          {snapshot.capSeasons.map((season) => {
            const barColor = season.overCap
              ? "bg-rose-500"
              : season.utilizationPct >= 85
                ? "bg-amber-500"
                : "bg-emerald-500";
            return (
              <div
                key={season.year}
                className="min-w-0 rounded-lg border border-slate-200/80 bg-white px-2 py-1.5"
                title={`${season.label}: ${formatMoney(season.committed)} committed (${season.signedCount} signed)`}
              >
                <div className="flex items-baseline justify-between gap-1 leading-none">
                  <span className="text-[11px] font-semibold text-slate-800">
                    {season.label}
                  </span>
                  <span className="text-[10px] tabular-nums text-slate-500">
                    {season.signedCount} signed
                  </span>
                </div>
                <div className="my-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${season.utilizationPct}%` }}
                  />
                </div>
                <div
                  className={cn(
                    "truncate text-[10px] font-semibold tabular-nums leading-none",
                    season.overCap ? "text-rose-700" : "text-slate-700",
                  )}
                >
                  {season.overCap
                    ? `${formatCompactMoney(season.remaining)} over`
                    : `${formatCompactMoney(season.remaining)} free`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Positional Strength & Depth Pills + Expand Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 lg:justify-end">
          <div
            role="group"
            aria-label="Roster positional strength"
            className="flex flex-wrap items-center gap-1"
          >
            {snapshot.positions.map((pos) => {
              const style = POSITION_STATUS_STYLES[pos.status];
              const isSelected = activeFilterGroup === pos.filterGroup;
              const interactive = Boolean(onSelectFilterGroup);
              const content = (
                <>
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${style.dot}`}
                    aria-hidden="true"
                  />
                  <span className="font-bold">{pos.slot}</span>
                  <span className="tabular-nums opacity-85">
                    {pos.starterAvgRating != null
                      ? Math.round(pos.starterAvgRating)
                      : "–"}
                  </span>
                  <span className="text-[10px] tabular-nums opacity-65">
                    ({pos.playerCount})
                  </span>
                </>
              );
              const title = `${pos.label}: ${style.label} · ${pos.playerCount} rostered (target ${pos.targetStarters})${pos.starterAvgRating != null ? ` · starter avg ${formatNumber(pos.starterAvgRating, 1)}` : ""}${interactive ? " · Click to filter" : ""}`;

              if (interactive) {
                return (
                  <button
                    key={pos.slot}
                    type="button"
                    aria-pressed={isSelected}
                    title={title}
                    onClick={() =>
                      onSelectFilterGroup?.(
                        isSelected ? "all" : pos.filterGroup,
                      )
                    }
                    className={cn(
                      "inline-flex min-h-7 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors",
                      style.pill,
                      isSelected && "ring-2 ring-slate-900 ring-offset-1",
                    )}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <span
                  key={pos.slot}
                  title={title}
                  className={cn(
                    "inline-flex min-h-7 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]",
                    style.pill,
                  )}
                >
                  {content}
                </span>
              );
            })}
          </div>

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
            className="inline-flex min-h-7 items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            {expanded ? "Hide" : "Details"}
            {expanded ? (
              <ChevronUp size={13} aria-hidden="true" />
            ) : (
              <ChevronDown size={13} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Details Drawer */}
      {expanded && (
        <div className="mt-2.5 grid gap-3 border-t border-slate-200 pt-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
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
