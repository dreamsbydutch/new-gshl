import type { Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";

export type TradeRequest = {
  seasonId: Id<"seasons">;
  teamAId: Id<"teams">;
  teamBId: Id<"teams">;
  effectiveDate: string;
  playerIdsA: Id<"players">[];
  playerIdsB: Id<"players">[];
  pickIdsA: Id<"draftPicks">[];
  pickIdsB: Id<"draftPicks">[];
  notes: string;
};

export type Ctx = QueryCtx | MutationCtx;
