"use client";

import { useMobileScrollCollapse } from "@gshl-hooks/features/useMobileScrollCollapse";
import { cn } from "@gshl-utils";
import type {
  PageContextNavigationProps,
  PageContextSubRowProps,
} from "@gshl-types";

/** Keeps page-level controls together in one sticky, scroll-safe surface. */
export function PageContextNavigation({
  children,
  ariaLabel,
  className,
  mobileRows = 1,
}: PageContextNavigationProps) {
  return (
    <nav
      aria-label={ariaLabel}
      data-page-context-rows={mobileRows}
      className={cn(
        "sticky top-[env(safe-area-inset-top)] z-40 border-b border-slate-200 bg-white/95 backdrop-blur lg:top-[calc(var(--app-primary-nav-height)+env(safe-area-inset-top))] print:hidden",
        className,
      )}
    >
      {children}
    </nav>
  );
}

/**
 * Collapsible secondary row inside `PageContextNavigation`.
 * On mobile (`< lg`), collapses on scroll-down to reclaim vertical reading space
 * and reveals on scroll-up, near the top of the page, on keyboard focus, or when
 * the active section changes. Always stays visible on desktop (`lg:`).
 */
export function PageContextSubRow({
  children,
  ariaLabel,
  className,
  resetKey,
}: PageContextSubRowProps) {
  const { collapsed, expand } = useMobileScrollCollapse(resetKey);

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-collapsed={collapsed ? "true" : "false"}
      onFocusCapture={expand}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none lg:grid-rows-[1fr] lg:opacity-100",
        collapsed
          ? "pointer-events-none grid-rows-[0fr] opacity-0 lg:pointer-events-auto"
          : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div
        className={cn(
          "overflow-hidden",
          collapsed
            ? "border-t border-transparent lg:border-slate-100"
            : "border-t border-slate-100",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
