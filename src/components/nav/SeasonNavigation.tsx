"use client";

import { useGlobalSeasonContextNavigation } from "@gshl-hooks";
import { CalendarRange, RotateCcw } from "lucide-react";

import type {
  GlobalSeasonSelectFallbackProps,
  GlobalSeasonSelectProps,
} from "@gshl-types";
import { Skeleton } from "@gshl-ui";
import { cn } from "@gshl-utils";

export function GlobalSeasonSelectFallback({
  placement,
}: GlobalSeasonSelectFallbackProps) {
  return (
    <Skeleton
      aria-hidden="true"
      className={cn(
        "h-8 rounded-md",
        placement === "mobile" ? "w-[5.25rem] bg-slate-200" : "w-[5.25rem] sm:w-28",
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
          "rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5 sm:px-1.5 sm:py-1",
        !isMobile && isHistoricalSeason && "border-amber-300 bg-amber-50",
      )}
    >
      <CalendarRange
        className={cn(
          "hidden h-4 w-4 shrink-0 sm:block",
          isMobile ? "text-slate-500" : "text-slate-500",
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
            "h-7 rounded-md border bg-white px-1.5 pr-5 text-[11px] font-semibold shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-1 sm:h-8 sm:px-2 sm:pr-6 sm:text-xs motion-reduce:transition-none",
            isMobile
              ? "w-[5.25rem] border-slate-300 text-slate-900 focus-visible:ring-slate-500"
              : "w-[5.25rem] border-slate-300 text-slate-800 focus-visible:ring-slate-500 sm:w-24 xl:w-28",
            isHistoricalSeason && "border-amber-400 text-amber-950",
          )}
        >
          {options.map((season) => (
            <option key={season.id} value={season.id}>
              {season.name}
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
