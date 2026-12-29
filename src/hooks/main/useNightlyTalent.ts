"use client";

import { useEffect, useState } from "react";
import {
  bundledTalent,
  parseNightlyTalent,
} from "../../lib/utils/domain/nhl-current-talent";

const url =
  "https://raw.githubusercontent.com/dreamsbydutch/new-gshl/ratings-data/nhl-current-talent.json";

export function useNightlyTalent() {
  const [snapshot, setSnapshot] = useState(bundledTalent);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          credentials: "omit",
        });
        if (!response.ok) return;
        const next = parseNightlyTalent(await response.json());
        if (next)
          setSnapshot((previous) =>
            next.sourceFetchedAt > previous.sourceFetchedAt &&
            next.through >= previous.through
              ? next
              : previous,
          );
      } catch {
        // Offline or incomplete response. Keep the last verified observation.
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 3600000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);
  return snapshot;
}
