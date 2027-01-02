import type { Doc, Id } from "../../_generated/dataModel";

export type LineupRequest = {
  ownerId: Id<"owners">;
  teamId: Id<"teams">;
  updatedAt: number;
} & (
  | { policy: "draft"; explicitlyIncludedPlayers?: readonly Doc<"players">[] }
  | { policy: "signing" }
);
