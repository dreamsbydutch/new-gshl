import type { DraftRatingReview } from "../../../../src/lib/types/draft-history";
import type { DatabaseRecord } from "../../integrations/data/records";
import type { RankingEngineDataContext } from "./ranking-engine";
import {
  draftCohortReady,
  draftPublication,
  publicationScores,
  assertDraftMembership,
  draftChanges,
} from "../../../../src/lib/utils/domain/draft-merit";

export type CalderPatch = Extract<
  DraftRatingReview,
  { revision: string }
>["patches"][number];

/** Recompute in the full season cohort; refresh draft snapshots and any published GM race. */
export async function planCalderBackfill(
  rows: DatabaseRecord[],
  context: RankingEngineDataContext & {
    teamIds: readonly string[];
    draftProgress?: number;
  },
  opening = new Map<string, Set<string>>(),
): Promise<CalderPatch[]> {
  const regular = rows.filter((row) => row.seasonType === "RS");
  if (!draftCohortReady(regular)) return [];
  assertDraftMembership(regular, context.teamIds);
  const scores = publicationScores(
    context.draftPickRows ?? [],
    context.playerTotalRows ?? [],
    context.playerSplitRows ?? [],
    opening,
    context.teamIds,
    Number(
      context.seasonRows?.find(
        (s) => String(s.id ?? s._id) === String(regular[0]?.seasonId),
      )?.year,
    ),
    context.draftProgress,
  );
  const publication = draftPublication(regular, scores);
  return draftChanges(regular, publication).map(({ row, before, data }) => ({
    id: String(row.id),
    seasonId: String(row.seasonId),
    teamId: String(row.gshlTeamId),
    before,
    data,
  }));
}
