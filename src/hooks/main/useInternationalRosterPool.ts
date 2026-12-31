"use client";
import { z } from "zod";
import { useNHLResource } from "./useNHL";
const schema = z.object({
  stale: z.boolean(),
  players: z.array(
    z.object({
      id: z.string(),
      nhlPlayerId: z.number(),
      playerName: z.string(),
      birthYear: z.number().nullish(),
      nhlTeam: z.array(z.string()),
      position: z.string(),
      positions: z.array(z.string()),
      hockeyNationality: z.string().optional(),
      provisional: z.boolean(),
      hand: z.string().nullish(),
      rating: z.number(),
    }),
  ),
});
export function useInternationalRosterPool() {
  return useNHLResource("/api/international/rosters", schema, 300);
}
