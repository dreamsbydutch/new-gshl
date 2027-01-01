import type { DirectoryPlayer } from "../../../scripts/src/domains/maintenance/player-directory";

type Source = {
  seasonStartYear: number;
  seasonToken: string;
  players: DirectoryPlayer[];
};

export type Snapshot = { capturedAt: number; sources: Source[] };

export type Counts = {
  processed: number;
  updated: number;
  inserted: number;
  contractsInserted: number;
  contractsUpdated: number;
  seasonsInserted: number;
  skipped: number;
};
