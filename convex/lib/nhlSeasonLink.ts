import type { Link } from "./types/nhlSeasonLink";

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
