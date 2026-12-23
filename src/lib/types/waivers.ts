import type { FunctionReturnType } from "convex/server";
import type { api } from "@gshl-convex/_generated/api";

type WaiverPoolResult = FunctionReturnType<typeof api.waivers.pool>;
export type WaiverPlayer = WaiverPoolResult["players"][number];
export type WaiverPositionFilter = "all" | "F" | "D" | "G";
export type WaiverStat =
  | "G" | "A" | "P" | "PPP" | "SOG" | "HIT" | "BLK"
  | "W" | "GA" | "GAA" | "SV" | "SA" | "SV%" | "TOI";
export type WaiverSortKey =
  | "name"
  | "overall"
  | "season"
  | "games"
  | WaiverStat;
export type WaiverSort = {
  key: WaiverSortKey;
  direction: "ascending" | "descending";
};

export type WaiverSortProps = {
  sort: WaiverSort;
  onSort: (key: WaiverSortKey) => void;
};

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
