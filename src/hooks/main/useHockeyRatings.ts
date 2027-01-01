"use client";

import {
  HOCKEY_RATINGS_REFRESH_SECONDS,
  HOCKEY_RATINGS_URL,
  hockeyRatingsSchema,
} from "../../lib/utils/domain/hockey-ratings";
import { useNHLResource } from "./useNHL";

/** Hockey Talent for every NHL player, rebuilt every morning. */
export function useHockeyRatings() {
  return useNHLResource(
    HOCKEY_RATINGS_URL,
    hockeyRatingsSchema,
    HOCKEY_RATINGS_REFRESH_SECONDS,
  );
}
