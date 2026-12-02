import { playerWeekPerformanceRating } from "../domain/player-week-rating";
import { isCategoryImpactRating } from "./stat-rating";
import type {
  Player,
  PlayerWeekStatLine,
  TeamWeekStatLine,
  Week,
} from "@gshl-types";
import { keyBy } from "../core";
import type {
  WeekScheduleItemProps,
  TeamDisplayProps,
  ScoreDisplayProps,
  WeeklyGameType,
  ConferenceAbbr,
  GameTypeConfig,
} from "@gshl-types";
import { ResignableStatus as ResignableStatusEnum } from "../domain/constants";

export type {
  WeekScheduleItemProps,
  TeamDisplayProps,
  ScoreDisplayProps,
  WeeklyGameType as GameType,
  ConferenceAbbr,
  GameTypeConfig,
};

/**
 * Collects player ids that appear in weekly stats but are not present in the
 * active-player collection.
 */
export const collectInactivePlayerIds = (
  activePlayers: Player[],
  playerWeekStats: PlayerWeekStatLine[],
): string[] => {
  if (!playerWeekStats.length) {
    return [];
  }

  const activePlayerIdSet = new Set(
    activePlayers.map((player) => player.id).filter(Boolean),
  );
  const missingIds = new Set<string>();

  for (const stat of playerWeekStats) {
    const playerId = stat.playerId?.trim();
    if (playerId && !activePlayerIdSet.has(playerId)) {
      missingIds.add(playerId);
    }
  }

  return Array.from(missingIds);
};

/**
 * Builds a player lookup map keyed by player id.
 */
export const buildPlayerLookup = (players: Player[]): Map<string, Player> => {
  return keyBy(players, (player) => player.id);
};

/**
 * Groups weekly player stat rows by GSHL team and merges in player metadata.
 */
export const buildPlayerWeekStatsByTeam = (
  playerWeekStats: PlayerWeekStatLine[],
  playerLookup: Map<string, Player>,
): Record<string, (PlayerWeekStatLine & Player)[]> => {
  return playerWeekStats.reduce<
    Record<string, (PlayerWeekStatLine & Player)[]>
  >((acc, stat) => {
    const playerId = stat.playerId?.trim();
    const player = playerId ? playerLookup.get(playerId) : null;
    if (!stat.gshlTeamId) {
      return acc;
    }

    const teamRows = (acc[stat.gshlTeamId] ??= []);
    teamRows.push({
      ...stat,
      ...player,
      gshlTeamId: stat.gshlTeamId,
      firstName: player?.firstName ?? "",
      lastName: player?.lastName ?? "",
      fullName: player?.fullName ?? "",
      isActive: player?.isActive ?? false,
      isSignable: player?.isSignable ?? false,
      isResignable: player?.isResignable ?? ResignableStatusEnum.DRAFT,
    });
    return acc;
  }, {});
};

/**
 * Groups weekly team stat rows by team id.
 */
export const buildTeamWeekStatsByTeam = (
  teamWeekStats: TeamWeekStatLine[],
): Record<string, TeamWeekStatLine> => {
  return Object.fromEntries(keyBy(teamWeekStats, (stat) => stat.gshlTeamId));
};

/**
 * Returns the next week ids immediately following the selected week.
 */
export const getUpcomingWeekIds = (
  weeks: Week[],
  selectedWeekId: string | null,
  count = 2,
): string[] => {
  const currentIndex = weeks.findIndex((week) => week.id === selectedWeekId);
  if (currentIndex < 0) {
    return [];
  }

  return weeks
    .slice(currentIndex + 1, currentIndex + 1 + count)
    .map((week) => week.id)
    .filter(Boolean);
};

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
        !isCategoryImpactRating(row.ratingVersion) &&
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
