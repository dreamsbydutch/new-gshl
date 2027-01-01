"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Compass, Search, Shirt, UserRound, X } from "lucide-react";
import { useAppPathname, useAppRouter } from "@gshl-hooks";
import {
  dispatchOpenQuickSearch,
  useGlobalQuickSearch,
} from "@gshl-hooks/features/useGlobalQuickSearch";
import { ErrorBoundary } from "@gshl-ui";
import type { QuickSearchActionItem } from "@gshl-types";
import { cn } from "@gshl-utils";

const PlayerProfileContent = dynamic(
  () =>
    import("@gshl-components/player/PlayerProfileContent").then(
      (module) => module.PlayerProfileContent,
    ),
  {
    loading: () => (
      <p role="status" className="p-6 text-sm text-slate-600">
        Loading player profile...
      </p>
    ),
  },
);

const PROFILE_ERROR_FALLBACK = (
  <p role="alert" className="p-6 pt-16 text-sm text-slate-600">
    Player details could not be loaded. Close this profile and try again.
  </p>
);

/** Desktop navbar search trigger pill. */
export function DesktopQuickSearchTrigger() {
  return (
    <button
      type="button"
      onClick={dispatchOpenQuickSearch}
      aria-label="Search players, teams, or pages (Ctrl+K)"
      className="hidden min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none lg:inline-flex"
    >
      <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden xl:inline">Search</span>
      <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
        ⌘K
      </kbd>
    </button>
  );
}

/**
 * Global Cmd/Ctrl+K quick search dialog + mobile floating trigger on non-home pages.
 * Mounted once in `AppShell`.
 */
export function GlobalQuickSearch() {
  const { pathname } = useAppPathname();
  const { router } = useAppRouter();
  const search = useGlobalQuickSearch();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const profileDialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const profileTitleId = useId();

  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedPlayer, setSelectedPlayer] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const flatItems = useMemo<QuickSearchActionItem[]>(() => {
    const list: QuickSearchActionItem[] = [];
    for (const player of search.results.players) {
      list.push({
        kind: "player",
        id: `player:${player.id}`,
        name: player.fullName,
      });
    }
    for (const team of search.results.teams) {
      list.push({ kind: "link", id: `team:${team.id}`, href: team.href });
    }
    for (const dest of search.results.destinations) {
      list.push({ kind: "link", id: `dest:${dest.id}`, href: dest.href });
    }
    return list;
  }, [search.results]);

  useEffect(() => {
    setActiveIndex(0);
  }, [search.query, search.open]);

  useEffect(() => {
    if (!search.open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [search.open]);

  useEffect(() => {
    if (!selectedPlayer) return;
    const dialog = profileDialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [selectedPlayer]);

  const selectItem = (item: QuickSearchActionItem) => {
    search.closeSearch();
    if (item.kind === "player") {
      const playerId = item.id.replace(/^player:/, "");
      setSelectedPlayer({ id: playerId, name: item.name });
      return;
    }
    router.push(item.href);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!flatItems.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % flatItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (current) => (current - 1 + flatItems.length) % flatItems.length,
      );
    } else if (event.key === "Enter") {
      const selected = flatItems[activeIndex];
      if (selected) {
        event.preventDefault();
        selectItem(selected);
      }
    }
  };

  const showMobileFab = pathname !== "/" && pathname !== "/signin";
  const hasAnyResults = flatItems.length > 0;

  let runningIndex = 0;

  return (
    <>
      {showMobileFab ? (
        <button
          type="button"
          onClick={search.openSearch}
          aria-label="Quick search players, teams, or pages"
          className="fixed bottom-[calc(var(--app-primary-nav-height)+env(safe-area-inset-bottom)+0.75rem)] right-3 z-40 grid h-11 w-11 place-items-center rounded-full border border-slate-700/20 bg-slate-900/90 text-white shadow-lg backdrop-blur transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 motion-reduce:transition-none lg:hidden print:hidden"
        >
          <Search className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}

      {search.open &&
        typeof document !== "undefined" &&
        createPortal(
          <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onClose={search.closeSearch}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                dialogRef.current?.close();
              }
            }}
            className="fixed inset-0 mx-auto mt-[max(1rem,8dvh)] mb-auto max-h-[min(36rem,82dvh)] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
          >
            <div className="flex max-h-[min(36rem,82dvh)] flex-col">
              <h2 id={titleId} className="sr-only">
                Quick search
              </h2>
              <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
                <Search
                  className="h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  type="search"
                  value={search.query}
                  onChange={(event) => search.setQuery(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Search players, teams, or pages..."
                  aria-label="Search players, teams, or pages"
                  className="h-10 min-w-0 flex-1 bg-transparent text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  aria-label="Close search"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="overflow-y-auto p-2">
                {search.isLoading && search.query.trim().length > 0 ? (
                  <p role="status" className="px-3 py-6 text-center text-xs text-slate-500">
                    Loading players and teams…
                  </p>
                ) : !hasAnyResults ? (
                  <p className="px-3 py-6 text-center text-sm text-slate-500">
                    No matches for &ldquo;{search.query.trim()}&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {search.results.players.length > 0 ? (
                      <div>
                        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Players
                        </p>
                        <ul className="space-y-0.5">
                          {search.results.players.map((player) => {
                            const idx = runningIndex++;
                            const isActive = idx === activeIndex;
                            return (
                              <li key={player.id}>
                                <button
                                  type="button"
                                  onMouseEnter={() => setActiveIndex(idx)}
                                  onClick={() =>
                                    selectItem({
                                      kind: "player",
                                      id: `player:${player.id}`,
                                      name: player.fullName,
                                    })
                                  }
                                  className={cn(
                                    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
                                    isActive
                                      ? "bg-slate-100 text-slate-950"
                                      : "text-slate-800 hover:bg-slate-50",
                                  )}
                                >
                                  <UserRound
                                    className="h-4 w-4 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-semibold">
                                      {player.fullName}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500">
                                      {[
                                        player.nhlPos?.join("/"),
                                        player.nhlTeam,
                                        player.gshlTeamName ?? "Free Agent",
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                  </span>
                                  <ArrowRight
                                    className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}

                    {search.results.teams.length > 0 ? (
                      <div>
                        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Teams
                        </p>
                        <ul className="space-y-0.5">
                          {search.results.teams.map((team) => {
                            const idx = runningIndex++;
                            const isActive = idx === activeIndex;
                            return (
                              <li key={team.id}>
                                <button
                                  type="button"
                                  onMouseEnter={() => setActiveIndex(idx)}
                                  onClick={() =>
                                    selectItem({
                                      kind: "link",
                                      id: `team:${team.id}`,
                                      href: team.href,
                                    })
                                  }
                                  className={cn(
                                    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
                                    isActive
                                      ? "bg-slate-100 text-slate-950"
                                      : "text-slate-800 hover:bg-slate-50",
                                  )}
                                >
                                  {team.logoUrl ? (
                                    <Image
                                      src={team.logoUrl}
                                      alt=""
                                      width={24}
                                      height={24}
                                      className="h-6 w-6 shrink-0 object-contain"
                                    />
                                  ) : (
                                    <Shirt
                                      className="h-4 w-4 shrink-0 text-slate-400"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-semibold">
                                      {team.name}
                                    </span>
                                    {team.ownerName ? (
                                      <span className="block truncate text-xs text-slate-500">
                                        {team.ownerName}
                                      </span>
                                    ) : null}
                                  </span>
                                  <ArrowRight
                                    className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}

                    {search.results.destinations.length > 0 ? (
                      <div>
                        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Jump to
                        </p>
                        <ul className="space-y-0.5">
                          {search.results.destinations.map((dest) => {
                            const idx = runningIndex++;
                            const isActive = idx === activeIndex;
                            return (
                              <li key={dest.id}>
                                <button
                                  type="button"
                                  onMouseEnter={() => setActiveIndex(idx)}
                                  onClick={() =>
                                    selectItem({
                                      kind: "link",
                                      id: `dest:${dest.id}`,
                                      href: dest.href,
                                    })
                                  }
                                  className={cn(
                                    "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
                                    isActive
                                      ? "bg-slate-100 text-slate-950"
                                      : "text-slate-700 hover:bg-slate-50",
                                  )}
                                >
                                  <Compass
                                    className="h-4 w-4 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                  <span className="flex-1 truncate font-medium">
                                    {dest.label}
                                  </span>
                                  <ArrowRight
                                    className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <div className="hidden items-center justify-between border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500 sm:flex">
                <span>↑↓ navigate · ↵ open · Esc close</span>
                <span>Cmd/Ctrl + K</span>
              </div>
            </div>
          </dialog>,
          document.body,
        )}

      {selectedPlayer &&
        typeof document !== "undefined" &&
        createPortal(
          <dialog
            ref={profileDialogRef}
            aria-labelledby={profileTitleId}
            onClose={() => setSelectedPlayer(null)}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                profileDialogRef.current?.close();
              }
            }}
            className="fixed inset-0 m-auto h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 sm:h-[85dvh] sm:max-h-[85dvh]"
          >
            <div className="flex h-full flex-col">
              <h2 id={profileTitleId} className="sr-only">
                {selectedPlayer.name}
              </h2>
              <button
                autoFocus
                type="button"
                onClick={() => profileDialogRef.current?.close()}
                className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                aria-label="Close player profile"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
              <ErrorBoundary fallback={PROFILE_ERROR_FALLBACK}>
                <PlayerProfileContent
                  playerId={selectedPlayer.id}
                  context={{}}
                />
              </ErrorBoundary>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
