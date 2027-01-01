"use client";

/**
 * Toggle Components
 *
 * Reusable toggle components for navigation interfaces with custom rendering
 * support, loading states, and accessibility features.
 */

import { useRef, useEffect } from "react";
import { cn } from "@gshl-utils";
import type { HorizontalToggleProps } from "@gshl-types";
import { HorizontalScrollAffordance, Skeleton } from "@gshl-ui";
import { useHorizontalScrollAffordance } from "@gshl-hooks/features/useHorizontalScrollAffordance";

/**
 * Horizontal toggle component with scrollable item selector
 * @param props - Component props
 * @returns Horizontal scrollable toggle interface
 */
export function HorizontalToggle<T>({
  items,
  selectedItem,
  onSelect,
  getItemKey = (item: T) => String(item),
  getItemLabel = (item: T) => String(item),
  getItemDescription,
  renderCustomItem,
  loading = false,
  error = null,
  className,
  itemClassName,
}: HorizontalToggleProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedItemRef = useRef<HTMLButtonElement>(null);
  const selectedItemKey = selectedItem ? getItemKey(selectedItem) : null;
  const { canScrollLeft, canScrollRight, scrollByDirection } =
    useHorizontalScrollAffordance(containerRef, items.length);

  useEffect(() => {
    selectedItemRef.current?.scrollIntoView({
      block: "nearest",
      inline: "center",
    });
  }, [selectedItemKey]);

  if (loading) {
    return (
      <div className={className}>
        <div className="flex space-x-1">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-16 rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn("text-sm text-destructive", className)}>
        Error: {error}
      </div>
    );
  }

  if (!items?.length) {
    return (
      <div className={cn("text-sm text-muted-foreground", className)}>
        No items available
      </div>
    );
  }

  return (
    <div className="relative w-full min-w-0">
      <div
        ref={containerRef}
        className={cn(
          "no-scrollbar mx-auto flex flex-row gap-1 overflow-x-auto overflow-y-hidden whitespace-nowrap",
          className,
        )}
      >
        {items.map((item) => {
          const key = getItemKey(item);
          const isSelected = selectedItem === item;
          const label = getItemLabel(item);
          const description = getItemDescription?.(item);

          if (renderCustomItem) {
            return (
              <button
                type="button"
                key={key}
                ref={isSelected ? selectedItemRef : undefined}
                onClick={() => onSelect(item)}
                aria-pressed={isSelected}
                aria-label={label}
                title={description}
                className={cn(
                  "flex min-h-11 min-w-9 flex-shrink-0 cursor-pointer items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                  isSelected
                    ? "bg-slate-200 ring-1 ring-slate-400"
                    : "bg-transparent hover:bg-slate-100",
                )}
              >
                {renderCustomItem(item, isSelected)}
              </button>
            );
          }

          return (
            <button
              type="button"
              key={key}
              ref={isSelected ? selectedItemRef : undefined}
              onClick={() => onSelect(item)}
              aria-pressed={isSelected}
              className={cn(
                "min-h-11 rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                isSelected
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted hover:bg-muted/80",
                itemClassName,
              )}
              title={description}
            >
              {label}
            </button>
          );
        })}
      </div>
      <HorizontalScrollAffordance
        canScrollLeft={canScrollLeft}
        canScrollRight={canScrollRight}
        onScrollLeft={() => scrollByDirection("left")}
        onScrollRight={() => scrollByDirection("right")}
        label="options"
        fadeFromClassName="from-slate-50"
        compact
      />
    </div>
  );
}
