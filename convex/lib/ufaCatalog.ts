import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { resolveUfaSigningSeason } from "../../src/lib/utils/features/ufa-deadline";
import { selectSeasonScope } from "../../src/lib/utils/domain/season-scope";

const seasonYear = (season: Doc<"seasons">): number => {
  const year = Number(season.year);
  return Number.isFinite(year) ? year : Number.NEGATIVE_INFINITY;
};

export async function loadLatestNhlStats(
  db: DatabaseReader,
  orderedSeasons: readonly Doc<"seasons">[],
  signingSeason: Doc<"seasons"> | undefined,
  playerIds?: readonly string[],
): Promise<Doc<"playerNhlStatLines">[]> {
  if (playerIds?.length === 0) return [];
  const signingIndex = signingSeason
    ? orderedSeasons.findIndex((season) => season._id === signingSeason._id)
    : -1;

  for (let index = signingIndex; index >= 0; index -= 1) {
    const season = orderedSeasons[index];
    if (!season) continue;
    const range = db
      .query("playerNhlStatLines")
      .withIndex("by_seasonId", (query) => query.eq("seasonId", season._id));
    if (playerIds) {
      if (!(await range.first())) continue;
      const groups = await Promise.all(
        playerIds.map((playerId) =>
          db
            .query("playerNhlStatLines")
            .withIndex("by_seasonId_playerId", (q) =>
              q.eq("seasonId", season._id).eq("playerId", playerId),
            )
            .collect(),
        ),
      );
      return groups.flat().sort((a, b) => a._creationTime - b._creationTime);
    }
    const stats = await range.collect();
    if (stats.length) return stats;
  }

  return [];
}

export async function loadUfaSeasons(db: DatabaseReader) {
  const allOrderedSeasons = (await db.query("seasons").collect()).sort(
    (left, right) => seasonYear(left) - seasonYear(right),
  );
  const seasons = selectSeasonScope(allOrderedSeasons);
  return {
    seasons,
    allOrderedSeasons,
    signingSeason: resolveUfaSigningSeason(seasons),
  };
}

/** The teams and logos shown beside free agents and offers. */
export async function loadUfaLeague(
  db: DatabaseReader,
  signingSeason: Doc<"seasons"> | undefined,
) {
  const [nhlTeams, franchises, teams] = await Promise.all([
    db.query("nhlTeams").collect(),
    db.query("franchises").collect(),
    signingSeason
      ? db
          .query("teams")
          .withIndex("by_seasonId", (query) =>
            query.eq("seasonId", signingSeason._id),
          )
          .collect()
      : [],
  ]);
  return { nhlTeams, franchises, teams };
}

/** Everything that decides who is a free agent. */
export async function loadUfaMarket(db: DatabaseReader) {
  const [players, contracts] = await Promise.all([
    db
      .query("players")
      .withIndex("by_isActive_overallRating", (query) =>
        query.eq("isActive", true),
      )
      .collect(),
    db.query("contracts").collect(),
  ]);
  return { players, contracts };
}
