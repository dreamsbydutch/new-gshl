"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAppPathname, useAppSearchParams } from "@gshl-hooks";
import { getAppShellRouteContext } from "@gshl-utils";
import { hasInlineBackControl } from "@gshl-utils/features/app-shell";
import { MainNavbar } from "./MainNavbar";

export function AppNavbar() {
  const { search } = useAppSearchParams();
  return <MainNavbar search={search} />;
}

/**
 * Mobile-only back bar for deep routes that rely on shell back navigation
 * (shown on `< lg` where `MainNavbar` is bottom-docked without a back slot).
 */
export function MobileBackBar() {
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const routeContext = getAppShellRouteContext(pathname, search);

  if (
    !routeContext.backHref ||
    !routeContext.backLabel ||
    hasInlineBackControl(pathname)
  ) {
    return null;
  }

  return (
    <div className="border-b border-slate-200 bg-white/95 px-2 backdrop-blur lg:hidden print:hidden">
      <div className="mx-auto flex max-w-6xl items-center">
        <Link href={routeContext.backHref} className="gshl-text-action">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{routeContext.backLabel}</span>
        </Link>
      </div>
    </div>
  );
}
