
import type { Doc } from "../../_generated/dataModel";
import { type PUBLIC_TIMESTAMP_FIELDS } from "../weeklyEditionRows";

export type EditionRow = Doc<"weeklyEditions">;

export type PublicTimestampField = (typeof PUBLIC_TIMESTAMP_FIELDS)[number];

export type PublicRow<Row extends { _id: string }> = Omit<
  Row,
  "_id" | "_creationTime" | PublicTimestampField
> & {
  id: string;
} & Record<Extract<keyof Row, PublicTimestampField>, number>;
