import { seasonCategoryKey } from "./season-category";

type RatingSource = {
  isComplete?: unknown;
  previewRating?: unknown;
  performanceRating?: unknown;
};

function score(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

/** Legacy scores predate the completion flag. Live scores never count. */
export function hasFinalScores(game: {
  homeScore?: unknown;
  awayScore?: unknown;
  isComplete?: unknown;
}) {
  return (
    game.isComplete !== false &&
    score(game.homeScore) !== null &&
    score(game.awayScore) !== null
  );
}

export function finalMatchupRating(preview: number, realized: number) {
  if (![preview, realized].every(Number.isFinite))
    throw Error("Invalid matchup grade");
  return 0.25 * preview + 0.75 * realized;
}

export function matchupRatings(row: RatingSource) {
  const previewRating = score(row.previewRating);
  const performanceRating =
    row.isComplete === false ? null : score(row.performanceRating);
  const rating =
    previewRating !== null && performanceRating !== null
      ? finalMatchupRating(previewRating, performanceRating)
      : (previewRating ?? performanceRating);
  return { previewRating, performanceRating, rating };
}

export function matchupImportance(gameType: unknown) {
  switch (gameType) {
    case "LT":
      return 48;
    case "QF":
      return 68;
    case "SF":
      return 74;
    case "F":
      return 80;
    default:
      return 55;
  }
}

export function matchupCloseness(
  game: {
    homeScore?: unknown;
    awayScore?: unknown;
    isComplete?: unknown;
  },
  categories: readonly string[],
) {
  const home = score(game.homeScore);
  const away = score(game.awayScore);
  const count = new Set(categories.map(seasonCategoryKey)).size;
  if (
    game.isComplete === false ||
    home === null ||
    away === null ||
    !count ||
    !Number.isSafeInteger(home) ||
    !Number.isSafeInteger(away) ||
    home < 0 ||
    away < 0 ||
    home + away > count
  )
    return null;
  return marginCloseness(home - away, count);
}

function marginCloseness(margin: number, categories: number) {
  return 1 - Math.abs(margin) / categories;
}

export function matchupCompetitiveness(
  game: Parameters<typeof matchupCloseness>[0],
  categories: readonly string[],
) {
  const fraction = matchupCloseness(game, categories);
  return fraction === null ? null : 100 * fraction;
}

export function realizedMatchupRating(
  home: number,
  away: number,
  closeness: number,
) {
  if (![home, away, closeness].every(Number.isFinite))
    throw Error("Invalid matchup result");
  return (0.65 * (home + away)) / 2 + 35 * closeness;
}

export function compareMatchupRatings(
  left: RatingSource,
  right: RatingSource,
  direction: "asc" | "desc" = "desc",
) {
  const a = matchupRatings(left).rating;
  const b = matchupRatings(right).rating;
  return a === b
    ? 0
    : a === null
      ? 1
      : b === null
        ? -1
        : direction === "desc"
          ? b - a
          : a - b;
}

/** Use entering power percentiles before display scaling for previews and
 * completed games. Realized quality uses the two actual weekly grades. */
export function matchupMerit(
  home: number,
  away: number,
  importance: number,
  result?: {
    homeGrade: number;
    awayGrade: number;
    margin: number;
    categories: number;
  },
  weekStart?: string,
) {
  if (![home, away, importance].every(Number.isFinite))
    throw Error("Invalid matchup preview");
  const close = Math.max(0, 100 - Math.abs(home - away));
  // Week 14 was live at migration. Keep its published previews through
  // finalization and replay. Closed history uses the recalibrated weights.
  const legacy = weekStart === "2026-12-28";
  const pre =
    ((legacy ? 0.55 : 0.6) * (home + away)) / 2 +
    (legacy ? 0.3 : 0.25) * close +
    0.15 * importance;
  if (!result) return { pre, realized: null, grade: pre, competitive: close };
  const { homeGrade, awayGrade, margin, categories } = result;
  if (
    ![homeGrade, awayGrade, margin].every(Number.isFinite) ||
    !Number.isInteger(categories) ||
    categories < 1 ||
    Math.abs(margin) > categories
  )
    throw Error("Invalid matchup result");
  const closeness = marginCloseness(margin, categories);
  const realized = realizedMatchupRating(homeGrade, awayGrade, closeness);
  return {
    pre,
    realized,
    grade: finalMatchupRating(pre, realized),
    competitive: 100 * closeness,
  };
}
