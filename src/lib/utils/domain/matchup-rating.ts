import { seasonCategoryKey } from "./season-category";

type RatingSource = {
  previewRating?: unknown;
  performanceRating?: unknown;
  ratingPre?: unknown;
  ratingRealized?: unknown;
  rating?: unknown;
};

function score(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

export function finalMatchupRating(preview: number, realized: number) {
  if (![preview, realized].every(Number.isFinite))
    throw Error("Invalid matchup grade");
  return 0.25 * preview + 0.75 * realized;
}

export function matchupRatings(row: RatingSource) {
  const previewRating = score(
    row.previewRating === undefined ? row.ratingPre : row.previewRating,
  );
  const performanceRating = score(
    row.performanceRating === undefined
      ? row.ratingRealized
      : row.performanceRating,
  );
  const legacy =
    row.previewRating === undefined && row.performanceRating === undefined;
  const rating =
    previewRating !== null && performanceRating !== null
      ? finalMatchupRating(previewRating, performanceRating)
      : ((legacy ? score(row.rating) : null) ??
        previewRating ??
        performanceRating);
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

export function matchupCompetitiveness(
  game: {
    homeScore?: unknown;
    awayScore?: unknown;
    isComplete?: unknown;
    ratingCompetitive?: unknown;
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
    Math.abs(home - away) > count
  )
    return score(game.ratingCompetitive);
  return 100 * (1 - Math.abs(home - away) / count);
}
