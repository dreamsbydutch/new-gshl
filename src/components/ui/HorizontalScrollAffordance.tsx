"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { HorizontalScrollAffordanceProps } from "@gshl-types";
import { cn } from "@gshl-utils";

/**
 * Edge fade gradients (mobile + desktop) and prev/next chevron buttons (desktop)
 * that make horizontal scroll overflow visually obvious and mouse-friendly.
 */
export function HorizontalScrollAffordance({
  canScrollLeft,
  canScrollRight,
  onScrollLeft,
  onScrollRight,
  label,
  fadeFromClassName = "from-white",
  compact = false,
}: HorizontalScrollAffordanceProps) {
  const buttonClass = cn(
    "pointer-events-auto hidden items-center justify-center rounded-full border border-slate-300 bg-white/95 text-slate-700 shadow-sm backdrop-blur transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none sm:inline-flex",
    compact ? "h-7 w-7" : "h-8 w-8",
  );

  return (
    <>
      {canScrollLeft ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 left-0 z-20 flex items-center bg-gradient-to-r to-transparent pl-1 pr-4",
            fadeFromClassName,
          )}
        >
          <button
            type="button"
            onClick={onScrollLeft}
            aria-label={`Scroll ${label} left`}
            className={buttonClass}
          >
            <ChevronLeft
              className={compact ? "h-3.5 w-3.5" : "h-4 w-4"}
              aria-hidden="true"
            />
          </button>
        </div>
      ) : null}
      {canScrollRight ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 right-0 z-20 flex items-center justify-end bg-gradient-to-l to-transparent pl-4 pr-1",
            fadeFromClassName,
          )}
        >
          <button
            type="button"
            onClick={onScrollRight}
            aria-label={`Scroll ${label} right`}
            className={buttonClass}
          >
            <ChevronRight
              className={compact ? "h-3.5 w-3.5" : "h-4 w-4"}
              aria-hidden="true"
            />
          </button>
        </div>
      ) : null}
    </>
  );
}
