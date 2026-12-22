import type { FunctionReturnType } from "convex/server";
import type { api } from "@gshl-convex/_generated/api";

type WaiverPoolResult = FunctionReturnType<typeof api.waivers.pool>;
export type WaiverPlayer = WaiverPoolResult["players"][number];
export type WaiverPositionFilter = "all" | "F" | "D" | "G";
export type WaiverSortKey = "overall" | "season" | "games";

export interface WaiverScheduleDay {
  date: string;
  dayNumber: number;
  weekday: string;
  today: boolean;
  past: boolean;
  opponents: ReadonlyMap<string, string>;
}

export interface WaiverWeeklyScheduleInput {
  published: boolean;
  gameWeek: ReadonlyArray<{
    date: string;
    games: ReadonlyArray<{
      gameScheduleState: string;
      homeTeam: { abbrev: string };
      awayTeam: { abbrev: string };
    }>;
  }>;
}
