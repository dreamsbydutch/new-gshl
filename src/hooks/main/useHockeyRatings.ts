"use client";

import { useCallback, useEffect, useState } from "react";

import type { HockeySeasons } from "../../lib/types/hockey-ratings";
import {
  HOCKEY_RATINGS_REFRESH_SECONDS,
  HOCKEY_RATINGS_URL,
  hockeyRatingsSchema,
  parseSeasonRatings,
} from "../../lib/utils/domain/hockey-ratings";
import { useNHLResource } from "./useNHL";

/** Talent and this season's ratings, rebuilt every morning. */
export function useHockeyRatings() {
  return useNHLResource(
    HOCKEY_RATINGS_URL,
    hockeyRatingsSchema,
    HOCKEY_RATINGS_REFRESH_SECONDS,
  );
}

let loaded: Promise<HockeySeasons> | undefined;

/** Finished seasons never change, so they come with the app and load once. */
export function useFinishedHockeySeasons(enabled = true) {
  const [data, setData] = useState<HockeySeasons>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setFailed(false);
    loaded ??= import("../../lib/data/nhl-season-ratings.json").then((file) =>
      parseSeasonRatings(file.default),
    );
    loaded.then(
      (seasons) => active && setData(seasons),
      () => {
        loaded = undefined;
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [enabled, attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { data, failed, isLoading: enabled && !data && !failed, retry };
}
