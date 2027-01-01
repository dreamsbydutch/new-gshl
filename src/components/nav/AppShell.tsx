"use client";

import { Suspense } from "react";
import { useAppPathname } from "@gshl-hooks";
import { AppNavbar, MobileBackBar } from "./AppNavbar";
import { GlobalQuickSearch } from "./GlobalQuickSearch";
import { NavDefaults } from "./NavDefaults";
import { NavbarFallback } from "./NavbarFallback";
import { HistoricalSeasonBanner } from "./SeasonNavigation";
import { ErrorBoundary } from "@gshl-ui";
import type { AppShellProps } from "@gshl-lib/types/nav-props";

export function AppShell({ children }: AppShellProps) {
  const { pathname } = useAppPathname();
  const isStandaloneDraftRosterBoard =
    pathname === "/draft-roster-board" ||
    pathname.startsWith("/draft-roster-board/");

  if (isStandaloneDraftRosterBoard) {
    return <>{children}</>;
  }

  return (
    <>
      <NavDefaults />
      <a
        href="#app-content"
        className="sr-only fixed left-[max(0.75rem,env(safe-area-inset-left))] top-[calc(0.75rem+env(safe-area-inset-top))] z-[110] rounded-md bg-white px-4 py-3 font-semibold text-slate-950 shadow-lg focus:not-sr-only"
      >
        Skip to content
      </a>
      <Suspense fallback={null}>
        <ErrorBoundary fallback={<NavbarFallback />}>
          <AppNavbar />
        </ErrorBoundary>
      </Suspense>
      <Suspense fallback={null}>
        <ErrorBoundary fallback={null}>
          <GlobalQuickSearch />
        </ErrorBoundary>
      </Suspense>
      <div
        id="app-content"
        tabIndex={-1}
        className="min-h-dvh pb-[calc(var(--app-primary-nav-height)+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] outline-none lg:pb-0 lg:pt-[calc(var(--app-primary-nav-height)+env(safe-area-inset-top))] print:min-h-0 print:p-0"
      >
        <Suspense fallback={null}>
          <MobileBackBar />
        </Suspense>
        <Suspense fallback={null}>
          <ErrorBoundary fallback={null}>
            <HistoricalSeasonBanner />
          </ErrorBoundary>
        </Suspense>
        {children}
      </div>
    </>
  );
}
