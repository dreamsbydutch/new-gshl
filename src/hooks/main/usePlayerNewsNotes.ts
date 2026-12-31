"use client";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function usePlayerNewsNotes(playerId: string) {
  const data = useQuery(api.playerNews.recent, {
    playerId: playerId as Id<"players">,
  });
  return { data: data ?? [], isLoading: data === undefined };
}
