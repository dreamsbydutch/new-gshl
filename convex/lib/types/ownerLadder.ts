import { type compactOwnerRankings } from "../../../src/lib/utils/features/owner-rankings";

export type LadderRow = ReturnType<
  typeof compactOwnerRankings
>["rankings"][number];
