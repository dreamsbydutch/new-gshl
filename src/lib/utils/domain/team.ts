import type { Matchup } from "@gshl-types";

/**
 * Returns team matchup result.
 *
 * @param matchup - The matchup to use.
 * @param teamId - The team id to use.
 * @returns The requested team matchup result.
 */
export function getTeamMatchupResult(
  matchup: Pick<
    Matchup,
    "homeTeamId" | "awayTeamId" | "homeWin" | "awayWin" | "tie"
  >,
  teamId: string,
): "W" | "L" | "T" | null {
  if (matchup.tie === true) {
    return "T";
  }

  if (matchup.homeTeamId === teamId) {
    if (matchup.homeWin === true) return "W";
    if (matchup.awayWin === true) return "L";
    return null;
  }

  if (matchup.awayTeamId === teamId) {
    if (matchup.awayWin === true) return "W";
    if (matchup.homeWin === true) return "L";
    return null;
  }

  return null;
}
