import type { Doc } from "../../_generated/dataModel";

export type PackageAssets = Pick<
  Doc<"tradeProposals">,
  | "proposerPlayerIds"
  | "recipientPlayerIds"
  | "proposerPickIds"
  | "recipientPickIds"
>;

export type EnrichedProposalAsset =
  | {
      kind: "player";
      id: string;
      fullName: string;
      posGroup: string;
      nhlPos: string[];
      defenseSides?: string[] | null;
      nhlTeam: string[];
      currentRating: number | null;
      currentRank: number | null;
      overallRating: number | null;
      overallRank: number | null;
      isUnderContract: boolean;
      capHit: number | null;
      yearsRemaining: number | null;
      expiryStatus: string | null;
    }
  | {
      kind: "pick";
      id: string;
      label: string;
      round: number;
    };
