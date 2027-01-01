/** A report fetched too early stays provisional even if it sits on disk for weeks. */
export function reusableGameReport(
  gameDay: string | undefined,
  fetchedAt: string,
  today: string,
) {
  if (!gameDay) return false;
  const fetched = Date.parse(fetchedAt);
  const threshold = Date.parse(gameDay) + 3 * 86400000;
  return fetched >= threshold && threshold <= Date.parse(today);
}

/** Only an unambiguous lag can trigger the ordinary season refresh. */
export function nativeStatsBehind(
  counts: Map<string, number>,
  games: Record<string, number>,
) {
  if (counts.size !== 32 || Object.keys(games).length !== 32) return false;
  let behind = false;
  for (const [team, n] of counts) {
    const stored = games[team];
    if (
      !Number.isSafeInteger(n) ||
      n < 1 ||
      !Number.isSafeInteger(stored) ||
      stored === undefined ||
      stored < 0 ||
      stored > n
    )
      return false;
    if (stored < n) behind = true;
  }
  return behind;
}

export function assertTeamGames(
  counts: Map<string, number>,
  games: Record<string, number>,
) {
  if (
    counts.size !== 32 ||
    Object.keys(games).length !== 32 ||
    [...counts].some(
      ([team, n]) => !Number.isSafeInteger(n) || n < 1 || games[team] !== n,
    )
  )
    throw Error("Waiting for complete NHL stats");
}
