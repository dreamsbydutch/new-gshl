/**
 * Navigation State Store
 *
 * Zustand store for managing navigation state across the application
 * with persistence across browser sessions.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NavigationStoreState } from "@gshl-types";
import { migrateNavigationState } from "../utils/features/navigation-state";

// Empty ids mean "nothing chosen", so each page falls back to the current
// season, the current week and the signed-in owner.
const DEFAULT_STORE_STATE = {
  selectedScheduleType: "week",
  selectedSeasonId: "",
  selectedWeekId: "0",
  selectedOwnerId: "",
  selectedLockerRoomType: "roster",
  selectedLeagueOfficeType: "draft",
  selectedStandingsType: "overall",
  statsSearch: "",
} as const;

/**
 * Navigation state store with persistence
 * @returns Zustand store hook for navigation state
 */
export const useNavStore = create<NavigationStoreState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_STORE_STATE,

      setScheduleType: (type) => set({ selectedScheduleType: type }),
      // Week ids belong to a season. Reset the week whenever the season
      // changes so schedule queries never combine a new season with a stale
      // week from the previously selected season.
      setSeasonId: (id) =>
        set((state) =>
          state.selectedSeasonId === id
            ? { selectedSeasonId: id }
            : { selectedSeasonId: id, selectedWeekId: "0" },
        ),
      setWeekId: (id) => set({ selectedWeekId: id }),
      setOwnerId: (id) => set({ selectedOwnerId: id }),
      setLockerRoomType: (type) => set({ selectedLockerRoomType: type }),
      setLeagueOfficeType: (type) => set({ selectedLeagueOfficeType: type }),
      setStandingsType: (type) => set({ selectedStandingsType: type }),
      setStatsSearch: (search) => set({ statsSearch: search }),
      resetNavigation: () => set(DEFAULT_STORE_STATE),
      setDefaults: (defaults) => set({ ...get(), ...defaults }),
    }),
    {
      name: "gshl-nav-state",
      version: 1,
      migrate: migrateNavigationState,
      // The season and week are left out on purpose. Saving them reopened an
      // old week on the next visit instead of what is happening now.
      partialize: (state) => ({
        selectedScheduleType: state.selectedScheduleType,
        selectedOwnerId: state.selectedOwnerId,
        selectedLockerRoomType: state.selectedLockerRoomType,
        selectedLeagueOfficeType: state.selectedLeagueOfficeType,
        selectedStandingsType: state.selectedStandingsType,
        statsSearch: state.statsSearch,
      }),
    },
  ),
);
