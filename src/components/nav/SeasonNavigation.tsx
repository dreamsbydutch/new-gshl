"use client";

import { useState } from "react";
import { useAppPathname, useGlobalSeasonContextNavigation } from "@gshl-hooks";
import { CalendarRange, RotateCcw, X } from "lucide-react";

import type {
  GlobalSeasonSelectFallbackProps,
  GlobalSeasonSelectProps,
} from "@gshl-types";
import { Skeleton } from "@gshl-ui";
import { cn, formatSeasonEndYear } from "@gshl-utils";
import { isGlobalSeasonUrlPath } from "@gshl-utils/features/contextual-navigation";

export function GlobalSeasonSelectFallback({
  placement,
}: GlobalSeasonSelectFallbackProps) {
  return (
    <Skeleton
      aria-hidden="true"
      className={cn(
        "h-7 rounded-md sm:h-8",
        placement === "mobile" ? "w-[4.75rem] bg-slate-200" : "w-[4.75rem]",
      )}
    />
  );
}

export function GlobalSeasonSelect({
  currentSeason,
  isHistoricalSeason,
  onSelectSeason,
  options,
  placement,
  selectedSeason,
}: GlobalSeasonSelectProps) {
  const isMobile = placement === "mobile";

  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1",
        !isMobile &&
          "sm:rounded-lg sm:border sm:border-slate-200 sm:bg-slate-50 sm:px-1.5 sm:py-0.5",
        !isMobile && isHistoricalSeason && "sm:border-amber-300 sm:bg-amber-50",
      )}
    >
      <CalendarRange
        className={cn(
          "hidden h-4 w-4 shrink-0 sm:block",
          "text-slate-500",
          !isMobile && isHistoricalSeason && "text-amber-800",
        )}
        aria-hidden="true"
      />
      <label className="min-w-0">
        <span className="sr-only">League season</span>
        <select
          aria-label="League season"
          value={selectedSeason.id}
          onChange={(event) => onSelectSeason(event.target.value)}
          className={cn(
            "h-7 w-auto min-w-[4.75rem] rounded-md border px-2.5 pr-7 text-xs font-semibold tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 sm:h-8 sm:bg-white sm:shadow-sm motion-reduce:transition-none",
            isHistoricalSeason
              ? "border-amber-400 bg-amber-50 text-amber-950"
              : "border-slate-300 bg-white text-slate-900 sm:text-slate-800",
          )}
        >
          {options.map((season) => (
            <option key={season.id} value={season.id}>
              {formatSeasonEndYear(season)}
            </option>
          ))}
        </select>
      </label>
      {!isMobile && isHistoricalSeason && currentSeason ? (
        <button
          type="button"
          aria-label={`Return to ${currentSeason.name}`}
          title={`Return to ${currentSeason.name}`}
          onClick={() => onSelectSeason(currentSeason.id)}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-1 sm:h-8 sm:w-8 motion-reduce:transition-none"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function DesktopPageSeasonSelect() {
  const navigation = useGlobalSeasonContextNavigation();
  const selected = navigation.selectedSeasonSummary;
  return (
    <div className="shrink-0">
      {navigation.isReady && selected ? (
        <GlobalSeasonSelect
          placement="desktop"
          currentSeason={navigation.currentSeasonSummary}
          isHistoricalSeason={navigation.isHistoricalSeason}
          onSelectSeason={navigation.selectSeason}
          options={[...navigation.seasonOptions].sort(
            (a, b) => b.year - a.year,
          )}
          selectedSeason={selected}
        />
      ) : (
        <GlobalSeasonSelectFallback placement="desktop" />
      )}
    </div>
  );
}

/**
 * Slim dismissible banner shown on season-scoped routes when browsing a
 * historical season so users don't mistake past standings/schedules for current.
 */
export function HistoricalSeasonBanner() {
  const { pathname } = useAppPathname();
  const navigation = useGlobalSeasonContextNavigation();
  const [dismissedSeasonId, setDismissedSeasonId] = useState<string | null>(
    null,
  );

  const selected = navigation.selectedSeasonSummary;
  const current = navigation.currentSeasonSummary;

  if (
    !isGlobalSeasonUrlPath(pathname) ||
    !navigation.isReady ||
    !navigation.isHistoricalSeason ||
    !selected ||
    !current ||
    dismissedSeasonId === selected.id
  ) {
    return null;
  }

  return (
    <div
      role="status"
      className="border-b border-amber-300/90 bg-amber-50 text-amber-950 print:hidden"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 py-1 text-xs sm:px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <CalendarRange
            className="h-3.5 w-3.5 shrink-0 text-amber-800"
            aria-hidden="true"
          />
          <span className="truncate font-semibold">
            Viewing {selected.name}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => navigation.selectSeason(current.id)}
            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-amber-400/80 bg-white px-2 py-1 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 motion-reduce:transition-none"
          >
            <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Return to {current.name}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissedSeasonId(selected.id)}
            aria-label="Dismiss historical season notice"
            className="grid h-8 w-8 place-items-center rounded-md text-amber-800 transition-colors hover:bg-amber-100 hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 motion-reduce:transition-none"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
