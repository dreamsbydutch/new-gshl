import type {
  Contract,
  DraftPick,
  Franchise,
  Matchup,
  Owner,
  Player,
  PlayerDayStatLine,
  PlayerNHLStatLine,
  PlayerSplitStatLine,
  PlayerTotalStatLine,
  PlayerWeekStatLine,
  Season,
  Team,
  TeamAward,
  TeamSeasonStatLine,
  Week,
} from "../../../src/lib/types";

export type Row = object & { _id: string };

/** Public rows in the shapes the shared utilities and browser hooks read. */
export interface PublicModels {
  contracts: Contract;
  draftPicks: DraftPick;
  franchises: Franchise;
  matchups: Matchup;
  owners: Owner;
  players: Player;
  seasons: Season;
  teamAwards: TeamAward;
  teamSeasonStatLines: TeamSeasonStatLine;
  teams: Team;
  weeks: Week;
}

// Tables without a shared model keep an open shape at the browser boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OpenRow = Record<string, any>;

export type PublicModel<T> = T extends keyof PublicModels
  ? PublicModels[T]
  : OpenRow;

export type Direction = "asc" | "desc";

interface ProjectedModels {
  playerDayStatLines: PlayerDayStatLine;
  playerWeekStatLines: PlayerWeekStatLine;
  playerSplitStatLines: PlayerSplitStatLine;
  playerTotalStatLines: PlayerTotalStatLine;
  playerNhlStatLines: PlayerNHLStatLine;
}

export type ListRow<T> = T extends keyof ProjectedModels
  ? ProjectedModels[T]
  : OpenRow;
