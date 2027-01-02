import type { Id } from "../../_generated/dataModel";

/** One free agent with everything the free agency screens show. */
export interface FreeAgentRow {
  playerId: Id<"players">;
  player: Record<string, unknown>;
  stats: Record<string, unknown> | null;
  contracts: Record<string, unknown>[];
}
