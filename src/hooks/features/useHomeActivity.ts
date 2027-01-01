"use client";

import type { UseHomeActivityOptions } from "@gshl-lib/types/home-props";
import {
  HOME_RECENT_ACTIVITY_LIMIT,
  prioritizeHomeActivity,
} from "@gshl-utils/features/home-dashboard";
import { groupLeagueActivity } from "@gshl-utils/features/league-activity";
import { useLeagueActivity } from "../main";
import { useLeagueToday } from "./useLeagueToday";

/** Today's moves, or the latest ones from the past week on a quiet day. */
export function useHomeActivity({
  seasonId,
  seasonLoading,
  ownerTeamId,
  opponentId,
  contenderIds,
}: UseHomeActivityOptions) {
  const today = useLeagueToday();
  const todays = useLeagueActivity(seasonId, 30, false, {
    end: today,
    days: 1,
  });
  const isQuiet =
    Boolean(seasonId) && !todays.isLoading && todays.data.length === 0;
  const recent = useLeagueActivity(isQuiet ? seasonId : undefined, 12, false, {
    end: today,
    days: 7,
  });
  return {
    isToday: !isQuiet,
    isLoading: seasonLoading || todays.isLoading || recent.isLoading,
    groups: isQuiet
      ? groupLeagueActivity(recent.data).slice(0, HOME_RECENT_ACTIVITY_LIMIT)
      : prioritizeHomeActivity(
          todays.data,
          ownerTeamId,
          opponentId,
          contenderIds,
        ),
  };
}
