"use client";

import { conferenceRatingRows } from "../../lib/utils/features/conference-contest";
import { useConferenceContestView } from "../main";

/**
 * Returns the server-derived Conference Contest view without raw history.
 */
export function useConferenceContestData() {
  const query = useConferenceContestView();

  return {
    ratings: conferenceRatingRows(query.data?.seasons ?? []),
    overall: query.data?.overall ?? null,
    seasons: query.data?.seasons ?? [],
    isLoading: query.isLoading,
    error: query.error,
    ready: !query.isLoading,
  };
}
