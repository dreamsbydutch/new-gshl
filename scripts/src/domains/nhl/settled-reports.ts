import { reusableGameReport } from "./nightly-talent";

/** The game a cached NHL report (by URL) or derived file (by name) belongs to. */
export function reportGame(source: string) {
  const whole =
    /(?:gamecenter\/|gameId=|^derived-[a-z0-9-]*?-)(20\d\d02\d{4})(?!\d)/.exec(
      source,
    );
  if (whole) return Number(whole[1]);
  const html = /htmlreports\/(20\d\d)20\d\d\/[A-Z]{2}(02\d{4})\.HTM/.exec(
    source,
  );
  return html ? Number(html[1] + html[2]) : undefined;
}

/**
 * Games whose reports were all fetched at least three days after the game. The
 * NHL still corrects newer ones, so those are fetched again, all together.
 */
export function settledGames(
  reports: readonly { url: string; fetchedAt: string }[],
  dates: ReadonlyMap<number, string>,
  today: string,
) {
  const settled = new Set<number>(),
    open = new Set<number>();
  for (const { url, fetchedAt } of reports) {
    const game = reportGame(url);
    if (game === undefined) continue;
    (reusableGameReport(dates.get(game), fetchedAt, today)
      ? settled
      : open
    ).add(game);
  }
  for (const game of open) settled.delete(game);
  return settled;
}
