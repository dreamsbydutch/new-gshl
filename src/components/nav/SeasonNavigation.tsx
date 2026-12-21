"use client";

import { useGlobalSeasonContextNavigation } from "@gshl-hooks";
import { CalendarRange, RotateCcw } from "lucide-react";

import type {
  GlobalSeasonSelectFallbackProps,
  GlobalSeasonSelectProps,
} from "@gshl-types";
import { Skeleton } from "@gshl-ui";
import { cn, formatSeasonEndYear } from "@gshl-utils";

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
