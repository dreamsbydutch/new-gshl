import { playerWeekPerformanceRating } from "../domain/player-week-rating";
import { isVersionedRating } from "../domain/rating-versions";
import type { PlayerWeekStatLine } from "@gshl-types";

export function sortWeeklyGames<
  T extends { awayTeamId: string; homeTeamId: string },
>(games: readonly T[], ratings: Map<string, number | null>) {
  function combined(game: T) {
    const away = ratings.get(game.awayTeamId);
    const home = ratings.get(game.homeTeamId);
    return away == null || home == null ? -Infinity : away + home;
  }
  return [...games].sort((a, b) => combined(b) - combined(a));
}

export function weeklySchedulePeriod(
  start: string | null,
  end: string | null,
  today: string,
) {
  const started = Boolean(start && start <= today);
  const completed = Boolean(end && end < today);
  const yesterday =
    started && !completed
      ? new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
      : null;
  return { started, completed, yesterday };
}

export function goalieMinimumApplies(
  started: boolean,
  completed: boolean,
  today: string,
) {
  const day = new Date(today).getUTCDay();
  return started && (completed || day === 6 || day === 0);
}

export function teamsBelowGoalieMinimum(
  rows: readonly Pick<PlayerWeekStatLine, "gshlTeamId" | "posGroup" | "GS">[],
) {
  const starts = new Map<string, number>();
  for (const row of rows) {
    const count = row.posGroup === "G" ? Number(row.GS) || 0 : 0;
    starts.set(row.gshlTeamId, (starts.get(row.gshlTeamId) ?? 0) + count);
  }
  return new Set(
    [...starts].filter(([, count]) => count < 2).map(([teamId]) => teamId),
  );
}

export function weeklyPlayerLeaders<
  T extends Pick<PlayerWeekStatLine, "playerId" | "Rating" | "posGroup"> &
    Partial<
      Pick<
        PlayerWeekStatLine,
        "GP" | "GS" | "G" | "A" | "W" | "SV" | "P" | "ratingVersion"
      >
    >,
>(rows: readonly T[]) {
  const ranked = rows
    .flatMap((row) => {
      if (
        ![row.GP, row.GS, row.G, row.A, row.W, row.SV].some(
          (value) => Number(value) > 0,
        )
      )
        return [];
      const legacy =
        !isVersionedRating(row.ratingVersion) &&
        row.Rating != null &&
        String(row.Rating).trim() !== ""
          ? Number(row.Rating)
          : null;
      const rating = playerWeekPerformanceRating(row) ?? legacy;
      if (rating === null || !Number.isFinite(rating)) return [];
      return [{ row, rating }];
    })
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        (Number(b.row.P) || 0) - (Number(a.row.P) || 0) ||
        (Number(b.row.SV) || 0) - (Number(a.row.SV) || 0) ||
        a.row.playerId.localeCompare(b.row.playerId),
    );
  const players = new Set<string>();
  const unique = ranked.filter(({ row }) => {
    if (players.has(row.playerId)) return false;
    players.add(row.playerId);
    return true;
  });
  return {
    skaters: unique.filter(({ row }) => row.posGroup !== "G").slice(0, 10),
    goalies: unique.filter(({ row }) => row.posGroup === "G").slice(0, 4),
  };
}
