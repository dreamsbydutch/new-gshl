"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { UfaOverviewMode } from "@gshl-types";
import { useAppMutation } from "./useAppMutation";

export function usePendingOfferCount(enabled: boolean) {
  return useQuery(api.ufa.pendingOfferCount, enabled ? {} : "skip") ?? 0;
}

export function useUfaPublicState(enabled = true) {
  const state = useQuery(api.ufa.publicState, enabled ? {} : "skip");
  return {
    data: state,
    isLoading: enabled && state === undefined,
  };
}

export function useUfaCatalog(mode: UfaOverviewMode, enabled = true) {
  const { data: state } = useUfaPublicState(enabled);
  const full = useQuery(
    api.frontend.ufaCatalog,
    enabled && mode === "full" ? {} : "skip",
  );
  const home = useQuery(
    api.frontend.ufaHomeCatalog,
    enabled && mode === "home" ? {} : "skip",
  );
  const catalog = mode === "home" ? home : full;
  return {
    state,
    catalog,
    isLoading: enabled && (state === undefined || catalog === undefined),
  };
}

export function useUfaOfferMutation() {
  return useAppMutation(api.ufa.submitOffer);
}
