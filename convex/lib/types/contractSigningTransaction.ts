import type { Doc, Id } from "../../_generated/dataModel";

export type SigningRequest = {
  playerId: Id<"players">;
  franchiseId: Id<"franchises">;
  seasonId: Id<"seasons">;
  contractLength: number;
  contractSalary: Doc<"contracts">["contractSalary"];
  contractType: Doc<"contracts">["contractType"];
  signingStatus: Doc<"contracts">["signingStatus"];
  expiryStatus: Doc<"contracts">["expiryStatus"];
  startDate: unknown;
  expiryDate: unknown;
};
