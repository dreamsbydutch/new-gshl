export type MatchupOutcomeCode = "W" | "L" | "T";
export type MatchupStreakResult = "W" | "L" | "T";

export interface TeamMatchupOutcome {
  code: MatchupOutcomeCode | null;
  resultTone: "win" | "loss" | "tie";
  streakResult: MatchupStreakResult | null;
}

const PLAYOFF_GAME_TYPES = new Set(["QF", "SF", "F"]);

function isFiniteScore(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Resolves a completed matchup outcome from one team's perspective.
 *
 * Under modern GSHL rules (`usesLegacyTies !== true`) and in all playoff
 * rounds, equal scores are awarded to the home team as a win (`W`) and to the
 * away team as a loss (`L`). Both count toward W/L streaks.
 */
export function resolveTeamMatchupOutcome(input: {
  isHome: boolean;
  teamScore?: number | null;
  opponentScore?: number | null;
  gameType?: string | null;
  usesLegacyTies?: boolean | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
}): TeamMatchupOutcome {
  const isPlayoff =
    typeof input.gameType === "string" &&
    PLAYOFF_GAME_TYPES.has(input.gameType);
  const allowTie = input.usesLegacyTies === true && !isPlayoff;

  if (isFiniteScore(input.teamScore) && isFiniteScore(input.opponentScore)) {
    if (input.teamScore > input.opponentScore) {
      return { code: "W", resultTone: "win", streakResult: "W" };
    }
    if (input.teamScore < input.opponentScore) {
      return { code: "L", resultTone: "loss", streakResult: "L" };
    }
    if (allowTie) {
      return { code: "T", resultTone: "tie", streakResult: "T" };
    }
    return input.isHome
      ? { code: "W", resultTone: "win", streakResult: "W" }
      : { code: "L", resultTone: "loss", streakResult: "L" };
  }

  if (input.tie === true) {
    if (allowTie) {
      return { code: "T", resultTone: "tie", streakResult: "T" };
    }
    return input.isHome
      ? { code: "W", resultTone: "win", streakResult: "W" }
      : { code: "L", resultTone: "loss", streakResult: "L" };
  }

  const teamWon = input.isHome
    ? input.homeWin === true
    : input.awayWin === true;
  if (teamWon) {
    return { code: "W", resultTone: "win", streakResult: "W" };
  }

  const teamLost = input.isHome
    ? input.awayWin === true
    : input.homeWin === true;
  if (teamLost) {
    return { code: "L", resultTone: "loss", streakResult: "L" };
  }

  return { code: null, resultTone: "tie", streakResult: null };
}

/**
 * Computes a team's trailing streak string (e.g. "3W", "2L", "1T") from
 * chronologically ordered matchup results.
 */
export function calculateMatchupStreak(
  results: readonly MatchupStreakResult[],
): string {
  const lastResult = results[results.length - 1];
  if (!lastResult) return "";

  let count = 1;
  for (let index = results.length - 2; index >= 0; index -= 1) {
    if (results[index] === lastResult) count += 1;
    else break;
  }

  return `${count}${lastResult}`;
}

/**
 * Normalizes a projected standings game card when a backend snapshot predates
 * home-win / home-loss resolution for non-legacy seasons.
 */
export function normalizeStandingsGameContext<
  T extends {
    isComplete: boolean;
    venueLabel?: "v" | "@";
    resultLabel: string;
    resultTone: "win" | "loss" | "tie" | "upcoming";
  },
>(game: T, usesLegacyTies?: boolean | null): T {
  if (
    usesLegacyTies === true ||
    !game.isComplete ||
    game.resultTone !== "tie"
  ) {
    return game;
  }

  const scoreMatch = /^T(\s+\d+-\d+)$/.exec(game.resultLabel.trim());
  const scoreSuffix = scoreMatch?.[1] ?? "";

  if (game.venueLabel === "v") {
    return {
      ...game,
      resultTone: "win",
      resultLabel: `W${scoreSuffix}`,
    };
  }

  if (game.venueLabel === "@") {
    return {
      ...game,
      resultTone: "loss",
      resultLabel: `L${scoreSuffix}`,
    };
  }

  return game;
}

/** Explicit live status takes precedence over stale flags. Imported games may have only a result. */
export function hasOfficialResult(game: {
  isComplete?: unknown;
  homeWin?: unknown;
  awayWin?: unknown;
  tie?: unknown;
}): boolean {
  return game.isComplete == null
    ? game.homeWin === true || game.awayWin === true || game.tie === true
    : game.isComplete === true;
}
