"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

export function usePlayerIdByNhlId(nhlId: number) {
  return useQuery(api.frontend.playerIdByNhlApiId, { nhlApiId: String(nhlId) });
}
