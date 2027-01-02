import type { Doc, Id } from "../../_generated/dataModel";
import type { WeeklyEditionFactPacket } from "../../../src/lib/types";

export type Edition = Doc<"weeklyEditions">;

export type Editor = Id<"authUsers"> | undefined;

export type EditionPublicationSource = Pick<
  Edition,
  | "seasonId"
  | "weekId"
  | "editionKey"
  | "issueType"
  | "issueLabel"
  | "seasonName"
  | "weekNum"
> & {
  startDate: number | null;
  endDate: number | null;
  scheduledFor: number | null;
  facts: WeeklyEditionFactPacket;
};

export type TemplatePublicationOptions = {
  editedBy?: Id<"authUsers">;
  refreshSource?: boolean;
  replaceEditorial?: boolean;
};
