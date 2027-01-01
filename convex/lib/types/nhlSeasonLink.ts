import type { Infer } from "convex/values";
import type { nhlStatLineHockeyRating } from "../nhlSeasonValueFields";

export type Link = Infer<typeof nhlStatLineHockeyRating>;

export type Revision = {
  sourceHash: unknown;
  sourceFetchedAt: unknown;
  seasonValue: unknown;
};
