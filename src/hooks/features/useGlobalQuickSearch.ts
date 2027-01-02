"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlayerDirectory, useSeasonState, useTeams } from "@gshl-hooks";
import { rankQuickSearchMatches } from "@gshl-utils/features/quick-search";

export const OPEN_QUICK_SEARCH_EVENT = "gshl:open-quick-search";

export function dispatchOpenQuickSearch() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_QUICK_SEARCH_EVENT));
  }
}

/**
 * Manages global Cmd/Ctrl+K quick search state and lazily queries active
 * players and current-season teams only while the modal is open.
 */
export function useGlobalQuickSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const seasonState = useSeasonState({ autoSelect: false });
  const seasonId =
    seasonState.currentSeason?.id ?? seasonState.defaultSeason?.id ?? null;

  const playersQuery = usePlayerDirectory({ enabled: open });
  const teamsQuery = useTeams({
    seasonId: seasonId ?? undefined,
    enabled: open && Boolean(seasonId),
  });

  const openSearch = useCallback(() => {
    setQuery("");
    setOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => {
          if (!current) setQuery("");
          return !current;
        });
      }
    };
    const handleCustomOpen = () => openSearch();

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener(OPEN_QUICK_SEARCH_EVENT, handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(OPEN_QUICK_SEARCH_EVENT, handleCustomOpen);
    };
  }, [openSearch]);

  const results = useMemo(
    () =>
      rankQuickSearchMatches(query, {
        players: playersQuery.data,
        teams: teamsQuery.data,
        seasonId,
      }),
    [playersQuery.data, query, seasonId, teamsQuery.data],
  );

  return {
    open,
    query,
    setQuery,
    openSearch,
    closeSearch,
    results,
    isLoading: open && (playersQuery.isLoading || teamsQuery.isLoading),
  };
}
