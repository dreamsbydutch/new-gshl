/**
 * Navigation Helpers
 *
 * Individual hooks for managing different aspects of navigation state.
 * Each hook provides getters, setters, and smart defaults for its navigation section.
 */

import { useNavStore } from "@gshl-cache";
import { useSeasonState, useWeeks } from "../main";
import { selectWeekForReferenceDate } from "@gshl-utils";
import { useEffect } from "react";
import type { NavigationSelectionOptions } from "@gshl-types";
import type {
  UseSeasonNavigationOptions,
  UseWeekNavigationOptions,
} from "@gshl-lib/types/hook-feature-options";

function useNavigationSelection(options: NavigationSelectionOptions) {
  const selectedValue = useNavStore(options.selector);
  const setSelectedValue = useNavStore(options.setter);
  const resolvedValue =
    selectedValue === "" ? (options.fallback ?? selectedValue) : selectedValue;

  return {
    selectedValue: resolvedValue,
    setSelectedValue,
  };
}

/**
 * Schedule type navigation hook
 * @returns Schedule type state and setter with default fallback to "week"
 */
export function useScheduleNavigation() {
  const { selectedValue, setSelectedValue } = useNavigationSelection({
    selector: (state) => state.selectedScheduleType,
    setter: (state) => state.setScheduleType,
    fallback: "week",
  });

  return {
    selectedType: selectedValue,
    setSelectedType: setSelectedValue,
  };
}

/**
 * Standings type navigation hook
 * @returns Standings type state and setter with default fallback to "overall"
 */
export function useStandingsNavigation() {
  const { selectedValue, setSelectedValue } = useNavigationSelection({
    selector: (state) => state.selectedStandingsType,
    setter: (state) => state.setStandingsType,
    fallback: "overall",
  });

  return {
    selectedType: selectedValue,
    setSelectedType: setSelectedValue,
  };
}

/**
 * Locker room type navigation hook
 * @returns Locker room type state and setter with default fallback to "roster"
 */
export function useLockerRoomNavigation() {
  const { selectedValue, setSelectedValue } = useNavigationSelection({
    selector: (state) => state.selectedLockerRoomType,
    setter: (state) => state.setLockerRoomType,
    fallback: "roster",
  });

  return {
    selectedType: selectedValue,
    setSelectedType: setSelectedValue,
  };
}

/**
 * League office type navigation hook
 * @returns League office type state and setter with default fallback to Draft Classes
 */
export function useLeagueOfficeNavigation() {
  const { selectedValue, setSelectedValue } = useNavigationSelection({
    selector: (state) => state.selectedLeagueOfficeType,
    setter: (state) => state.setLeagueOfficeType,
    fallback: "draft",
  });

  return {
    selectedType: selectedValue,
    setSelectedType: setSelectedValue,
  };
}

/**
 * Season navigation hook with smart defaults
 * Automatically selects current season â†’ next season â†’ most recent season
 * @returns Season data, ID, and setter with intelligent fallback logic
 */
export function useSeasonNavigation(options: UseSeasonNavigationOptions = {}) {
  const {
    selectedSeason,
    currentSeason,
    defaultSeason,
    selectedSeasonSummary,
    currentSeasonSummary,
    defaultSeasonSummary,
    seasonOptions,
    selectedSeasonId,
    setSelectedSeasonId,
    isSelectedSeasonLoading,
  } = useSeasonState({ autoSelect: options.autoSelect ?? true });

  return {
    selectedSeason: selectedSeason ?? currentSeason ?? defaultSeason,
    selectedSeasonSummary:
      selectedSeasonSummary ?? currentSeasonSummary ?? defaultSeasonSummary,
    currentSeasonSummary,
    defaultSeasonSummary,
    seasonOptions,
    selectedSeasonId,
    setSelectedSeasonId,
    isSelectedSeasonLoading,
  };
}

/**
 * Week navigation hook with smart defaults
 * Automatically selects current week â†’ next week â†’ previous week
 * @returns Week data, ID, and setter with intelligent fallback logic
 */
export function useWeekNavigation(options: UseWeekNavigationOptions = {}) {
  const selectedWeekId = useNavStore((state) => state.selectedWeekId);
  const setWeekId = useNavStore((state) => state.setWeekId);
  const storedSeasonId = useNavStore((state) => state.selectedSeasonId);
  const selectedSeasonId =
    options.seasonId !== undefined ? options.seasonId : storedSeasonId;
  const { data: weeks = [], isLoading } = useWeeks({
    seasonId: selectedSeasonId,
    orderBy: { startDate: "asc" },
    enabled: Boolean(selectedSeasonId),
  });
  const selectedWeek = selectWeekForReferenceDate({
    weeks,
    referenceDate: new Date(),
  });

  useEffect(() => {
    if (options.autoSelect === false) return;
    if (!selectedSeasonId) return;

    if (isLoading) return;

    if (weeks.some((week) => week.id === selectedWeekId)) return;

    if (selectedWeek?.id) {
      setWeekId(selectedWeek.id);
      return;
    }
  }, [
    selectedWeekId,
    selectedSeasonId,
    selectedWeek,
    weeks,
    isLoading,
    setWeekId,
    options.autoSelect,
  ]);

  return {
    selectedWeek,
    selectedWeekId: selectedWeekId,
    setSelectedWeekId: setWeekId,
  };
}

/**
 * Team/owner navigation hook
 * @returns Owner ID and setter for team selection
 */
export function useTeamNavigation() {
  const { selectedValue, setSelectedValue } = useNavigationSelection({
    selector: (state) => state.selectedOwnerId,
    setter: (state) => state.setOwnerId,
  });

  return {
    selectedOwnerId: selectedValue,
    setSelectedOwnerId: setSelectedValue,
  };
}

/**
 * Master navigation hook
 * @returns All navigation sections in a single object
 */
export function useAllNavigation() {
  const schedule = useScheduleNavigation();
  const standings = useStandingsNavigation();
  const lockerRoom = useLockerRoomNavigation();
  const leagueOffice = useLeagueOfficeNavigation();
  const season = useSeasonNavigation();
  const week = useWeekNavigation();
  const team = useTeamNavigation();

  return {
    schedule,
    standings,
    lockerRoom,
    leagueOffice,
    season,
    week,
    team,
  };
}
