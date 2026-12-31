import type { Infer } from "convex/values";
import type { nhlStatLineHockeyRating } from "./nhlSeasonValueFields";

type Link = Infer<typeof nhlStatLineHockeyRating>;
type Revision = {
  sourceHash: unknown;
  sourceFetchedAt: unknown;
  seasonValue: unknown;
};

/** Only the versioned source owns the score. Retain explicit nulls for unavailable results. */
export function seasonLink(link: Link, sourceHash: string): Link {
  const result = { ...link };
  delete result.sourceHash;
  if (link.qualification === "ranked") {
    if (!link.sourceId || !sourceHash || link.sourceFetchedAt === undefined)
      throw Error("Incomplete ranked NHL source link");
    delete result.seasonValue;
    delete result.rank;
    result.sourceHash = sourceHash;
  }
  return result;
}

export function matchesSeasonRevision(link: Link, source: Revision) {
  if (
    link.sourceFetchedAt !== undefined &&
    link.sourceFetchedAt !== source.sourceFetchedAt
  )
    return false;
  if (link.sourceHash !== undefined)
    return (
      !!link.sourceHash &&
      link.sourceHash === source.sourceHash &&
      link.sourceFetchedAt !== undefined &&
      link.seasonValue === undefined &&
      link.rank === undefined
    );
  return (
    link.seasonValue !== undefined && link.seasonValue === source.seasonValue
  );
}
