import type { NhlNightlySignals } from "../../types/nhl-current-talent";

type Exposure = { games: number; minutes: number };
export function validNhlExposure(row: Exposure, year: number, through: string) {
  // A traded player can exceed one team's schedule. Bound by possible playing days instead.
  const days =
    Math.floor((Date.parse(through) - Date.UTC(year, 6, 1)) / 86400000) + 1;
  return (
    Number.isSafeInteger(row.games) &&
    row.games > 0 &&
    row.games <= days &&
    Number.isFinite(row.minutes) &&
    row.minutes > 0 &&
    row.minutes <= 65 * row.games
  );
}

export function completeNhlSignals(
  signals: NhlNightlySignals | undefined,
  through: string,
  rows: readonly { position: string; nhlPlayerId: number }[],
) {
  return (
    signals?.through === through &&
    Number.isInteger(signals.games) &&
    signals.games >= 672 &&
    signals.games <= 1344 &&
    !!signals.players &&
    rows.every((row) => {
      if (row.position === "D") return true;
      const signal = signals.players[row.nhlPlayerId];
      return signal?.pos === row.position && Number.isFinite(signal.value);
    })
  );
}
