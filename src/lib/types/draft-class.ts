import type { DraftContract, PlayerDirectoryEntry } from "./database";

export type DraftClassCertainty = "all" | "guaranteed" | "projected";
export type DraftClassPosition = "all" | "F" | "D" | "G";

export interface DraftClassRow {
  player: PlayerDirectoryEntry;
  expiringContract?: DraftContract;
  isGuaranteedUfa: boolean;
}

export interface DraftClassSummary {
  available: number;
  guaranteedUfas: number;
  goalies: number;
  averageRating: number | null;
}
