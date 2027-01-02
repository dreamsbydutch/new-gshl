import type { Id } from "../../_generated/dataModel";

export type PowerPreviewArgs = {
  weekId?: Id<"weeks">;
  referenceDate?: string;
  take: number;
};
