export interface PlayerProfileContext {
  seasonId?: string;
  weekId?: string;
  weekLabel?: string;
  teamId?: string;
  starRank?: number;
}

import type {
  PlayerDayStatLine,
  PlayerWeekStatLine,
  PlayerTotalStatLine,
} from "./database";
export type PlayerProfileStatLine =
  | PlayerDayStatLine
  | PlayerWeekStatLine
  | PlayerTotalStatLine;
