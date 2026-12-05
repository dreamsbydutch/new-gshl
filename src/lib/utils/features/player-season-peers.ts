import type {
  PlayerTotalStatLine,
  PlayerNHLStatLine,
  Season,
} from "@gshl-types";
import { gshlPerformanceRating } from "../domain/gshl-performance-rating";
import { playerSeasonColumns } from "./player-game-log";

export function seasonPeerSnapshot(
  totals: readonly PlayerTotalStatLine[],
  playerId: string,
  season: Season | undefined,
) {
  const regular = totals.filter(
    (row) =>
      row.seasonId === season?.id &&
      row.seasonType === "RS" &&
      Number(row.GS) > 0,
  );
  return compareSeasonPeers(
    regular,
    playerId,
    season,
    (row) => gshlPerformanceRating(row, "playerTotalStatLines"),
    (row) => row.GS,
  );
}

export function nhlSeasonPeerSnapshot(
  totals: readonly PlayerNHLStatLine[],
  playerId: string,
  season: Season | undefined,
) {
  const played = totals.filter(
    (row) => row.seasonId === season?.id && Number(row.GP) > 0,
  );
  return compareSeasonPeers(
    played,
    playerId,
    season,
    (row) => numericStat(row.seasonRating),
    (row) => row.GP,
  );
}

function numericStat(value: unknown) {
  return typeof value === "number" ||
    (typeof value === "string" && value.trim())
    ? Number(value)
    : null;
}

function compareSeasonPeers<T extends PlayerNHLStatLine | PlayerTotalStatLine>(
  regular: readonly T[],
  playerId: string,
  season: Season | undefined,
  rating: (row: T) => number | null,
  appearances: (row: T) => string,
) {
  const player = regular.find((row) => row.playerId === playerId);
  if (!season || !player) return null;
  const peers = regular.filter((row) => row.posGroup === player.posGroup);
  const compare = (read: (row: T) => number | null, inverse = false) => {
    const value = read(player);
    const values = peers
      .map(read)
      .filter((n): n is number => n !== null && Number.isFinite(n));
    if (value === null || !Number.isFinite(value)) return null;
    const rank =
      1 + values.filter((n) => (inverse ? n < value : n > value)).length;
    return { value, rank, count: values.length };
  };
  const columns = playerSeasonColumns(
    season.categories,
    player.posGroup === "G",
  );
  return {
    group:
      player.posGroup === "G"
        ? "goalies"
        : player.posGroup === "D"
          ? "defensemen"
          : "forwards",
    appearances: appearances(player),
    rating: compare(rating),
    categories: columns.map((column) => ({
      ...column,
      result: compare(
        (row) => numericStat(row[column.field]),
        column.field === "GA" || column.isInverse === true,
      ),
    })),
  };
}
