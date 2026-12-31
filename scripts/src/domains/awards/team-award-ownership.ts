import { rankedAwardKeys } from "../../../../src/lib/utils/domain/award-rankings";

/** Full replacement deletes omitted records. Check every season before the first write. */
export function assertRankedAwardsComplete(
  seasons: readonly { seasonId: string; awards: readonly { award: string }[] }[],
) {
  for (const season of seasons) {
    const missing = rankedAwardKeys.filter(
      (key) => !season.awards.some((row) => row.award === key),
    );
    if (missing.length)
      throw new Error(
        `Incomplete ranked awards for ${season.seasonId}: ${missing.join(", ")}`,
      );
  }
}

export type TeamAwardPodium = {
  winnerId: string;
  nomineeIds: string[];
};

export function mapTeamAwardPodiumToOwners(
  podium: TeamAwardPodium,
  ownerIdByTeamId: ReadonlyMap<string, string>,
): { ownerId: string; nomineeIds: string[] } | null {
  const ownerId = ownerIdByTeamId.get(podium.winnerId);
  if (!ownerId) return null;

  return {
    ownerId,
    nomineeIds: Array.from(
      new Set(
        podium.nomineeIds
          .map((teamId) => ownerIdByTeamId.get(teamId))
          .filter((id): id is string => Boolean(id)),
      ),
    ),
  };
}
