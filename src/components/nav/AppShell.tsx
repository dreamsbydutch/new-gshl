"use client";

import { Suspense } from "react";
import { useAppPathname } from "@gshl-hooks";
import { AppNavbar, MobileBackBar } from "./AppNavbar";
import { GlobalQuickSearch } from "./GlobalQuickSearch";
import { NavDefaults } from "./NavDefaults";
import { HistoricalSeasonBanner } from "./SeasonNavigation";

export function AppShell({ children }: { children: React.ReactNode }) {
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
        <AppNavbar />
      </Suspense>
      <Suspense fallback={null}>
        <GlobalQuickSearch />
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
          <HistoricalSeasonBanner />
        </Suspense>
        {children}
      </div>
    </>
  );
}
