export type SampleStatus = "unplayed" | "provisional" | "qualified";

/** A season sample qualifies for rankings at a quarter of the most games
 * anyone at the position has played: about 21 for skaters and 15 for goalies
 * over a full schedule, and fewer early in the year. Smaller samples keep
 * their grade but are not ranked. */
export function sampleStatus(games: unknown, mostGames: number): SampleStatus {
  const played = Number(games);
  if (!(played > 0)) return "unplayed";
  return played * 4 >= mostGames ? "qualified" : "provisional";
}

/** Most games played by position group. */
export function mostGamesByPosition(
  rows: Iterable<{ posGroup?: unknown; GP?: unknown }>,
): Map<string, number> {
  const most = new Map<string, number>();
  for (const { posGroup, GP } of rows) {
    const games = Number(GP);
    if (games > (most.get(String(posGroup)) ?? 0))
      most.set(String(posGroup), games);
  }
  return most;
}
