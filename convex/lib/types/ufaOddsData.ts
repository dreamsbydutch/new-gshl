import type { Doc, Id } from "../../_generated/dataModel";

export interface UfaOddsData {
  contracts: Doc<"contracts">[];
  franchises: Doc<"franchises">[];
  matchups: Doc<"matchups">[];
  orderedSeasons: Doc<"seasons">[];
  playerById: Map<string, Doc<"players">>;
  players: Doc<"players">[];
  ladderByOwner: Map<string, number>;
  teams: Doc<"teams">[];
  loadSigningWindow: (signingSeasonId: Id<"seasons">) => Promise<{
    nhlStats: Doc<"playerNhlStatLines">[];
    picks: Doc<"draftPicks">[];
  }>;
}
