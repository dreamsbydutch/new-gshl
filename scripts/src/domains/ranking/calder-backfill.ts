import type { DatabaseRecord } from "../../integrations/data/records";
import type { RankingEngineDataContext } from "./ranking-engine";
import { draftScores } from "./team-publication";

export type CalderPatch = {
  id: string;
  seasonId: string;
  teamId: string;
  before: { calderRating: unknown; calderRk: unknown };
  data: { calderRating: number | null; calderRk: number | null };
};

/** Recompute in the full season cohort; persist only the requested Calder fields. */
export async function planCalderBackfill(
  rows: DatabaseRecord[],
  context: RankingEngineDataContext,
  opening = new Map<string, Set<string>>(),
): Promise<CalderPatch[]> {
  const regular = rows.filter((row) => row.seasonType === "RS");
  if (!regular.length) return [];
  const scores = draftScores(
    context.draftPickRows ?? [],
    context.playerTotalRows ?? [],
    context.playerSplitRows ?? [],
    opening,
    regular.length,
  );
  const cohort = regular.map((row) => {
    const values = scores(String(row.gshlTeamId));
    return {
      row,
      rating: values.length
        ? values.reduce((v, n) => v + n, 0) / values.length
        : null,
    };
  });
  return cohort.flatMap(({ row, rating }) => {
    const before = row;
    const rank =
      rating === null
        ? null
        : 1 +
          cohort.filter((t) => t.rating != null && t.rating > rating + 1e-9)
            .length;
    if (before.calderRating === rating && before.calderRk === rank) return [];
    return [
      {
        id: String(row.id),
        seasonId: String(row.seasonId),
        teamId: String(row.gshlTeamId),
        before: {
          calderRating: before.calderRating ?? null,
          calderRk: before.calderRk ?? null,
        },
        data: { calderRating: rating, calderRk: rank },
      },
    ];
  });
}
