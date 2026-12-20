/**
 * Returns the current persisted navigation selections and reset action in a
 * single shallow-subscribed object for components that need navigation context.
 */
import { useShallow } from "zustand/react/shallow";
import { useNavStore } from "@gshl-cache";
import { useEffect, useState } from "react";

export function useNav() {
  return useNavStore(
    useShallow((state) => ({
      selectedSeasonId: state.selectedSeasonId,
      selectedOwnerId: state.selectedOwnerId,
      selectedWeekId: state.selectedWeekId,
      selectedLeagueOfficeType: state.selectedLeagueOfficeType,
      selectedLockerRoomType: state.selectedLockerRoomType,
      selectedScheduleType: state.selectedScheduleType,
      selectedStandingsType: state.selectedStandingsType,
      resetNavigation: state.resetNavigation,
    })),
  );
}

/** Keep the Stats tab's filters and page when switching primary destinations. */
export function useStatsNavigation(search?: string) {
  const savedSearch = useNavStore((state) => state.statsSearch);
  const setStatsSearch = useNavStore((state) => state.setStatsSearch);
  const { hasHydrated } = useNavigationHydration();
  useEffect(() => {
    if (hasHydrated && search !== undefined && search !== savedSearch) {
      setStatsSearch(search);
    }
  }, [hasHydrated, savedSearch, search, setStatsSearch]);
  const query = hasHydrated ? new URLSearchParams(savedSearch).toString() : "";
  return { href: query ? `/stats?${query}` : "/stats" };
}

/**
 * Persistence hydrates after the server/client render boundary. Contextual URL
 * defaults must wait for this signal or they can replace a user's stored state
 * with the store's legacy placeholder defaults.
 */
export function useNavigationHydration() {
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    setHasHydrated(useNavStore.persist.hasHydrated());
    const stopHydrating = useNavStore.persist.onHydrate(() => {
      setHasHydrated(false);
    });
    const finishHydrating = useNavStore.persist.onFinishHydration(() => {
      setHasHydrated(true);
    });

    return () => {
      stopHydrating();
      finishHydrating();
    };
  }, []);

  return { hasHydrated };
}
