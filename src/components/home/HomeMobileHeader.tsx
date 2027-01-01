"use client";

import Image from "next/image";
import Link from "next/link";
import { BarChart3, Search } from "lucide-react";
import { useAuthSession } from "@gshl-hooks";
import { dispatchOpenQuickSearch } from "@gshl-hooks/features/useGlobalQuickSearch";
import { NotificationBell } from "@gshl-components/notifications/NotificationBell";
import { Skeleton } from "@gshl-ui";
import type { Season } from "@gshl-types";

export function HomeMobileHeader({
  season,
  seasonLoading,
}: {
  season: Season | null | undefined;
  seasonLoading: boolean;
}) {
  const { session } = useAuthSession();

  return (
    <header className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2 lg:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <Image
          src="/favicon.ico"
          alt=""
          aria-hidden="true"
          width={28}
          height={28}
          className="h-7 w-7 shrink-0 rounded-full object-contain"
          priority
        />
        <span className="text-base font-black tracking-[0.08em] text-slate-950">
          GSHL
        </span>
        {seasonLoading ? (
          <Skeleton aria-hidden="true" className="h-5 w-16 rounded-full" />
        ) : season ? (
          <span className="truncate rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
            {season.name}
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={dispatchOpenQuickSearch}
          aria-label="Search players, teams, or pages"
          title="Search"
          className="grid min-h-11 min-w-11 place-items-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none"
        >
          <Search className="h-4 w-4 text-slate-600" aria-hidden="true" />
        </button>
        <Link
          href="/stats"
          aria-label="Player stats"
          title="Player stats"
          className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none"
        >
          <BarChart3 className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <span>Stats</span>
        </Link>
        {session?.user ? <NotificationBell /> : null}
      </div>
    </header>
  );
}
