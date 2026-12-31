"use client";

import { useMemo } from "react";
import { mergeConferenceViews } from "../../lib/utils/features/conference-contest";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

export function useConferenceContestView() {
  const recent = useQuery(api.conferenceContest.view, { part: "recent" });
  const history = useQuery(api.conferenceContest.view, { part: "history" });
  const result = useMemo(
    () =>
      recent && history ? mergeConferenceViews(recent, history) : undefined,
    [recent, history],
  );
  return {
    data: result,
    isLoading: result === undefined,
    error: null,
  };
}
