import type { PlayerTotalStatLine, Season } from "@gshl-types";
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
  const player = regular.find((row) => row.playerId === playerId);
  if (!season || !player) return null;
  const peers = regular.filter((row) => row.posGroup === player.posGroup);
  const compare = (
    read: (row: PlayerTotalStatLine) => number | null,
    inverse = false,
  ) => {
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
    starts: player.GS,
    rating: compare((row) =>
      gshlPerformanceRating(row, "playerTotalStatLines"),
    ),
    categories: columns.map((column) => ({
      ...column,
      result: compare(
        (row) => {
          const value = row[column.field];
          return typeof value === "number" ||
            (typeof value === "string" && value.trim())
            ? Number(value)
            : null;
        },
        column.field === "GA" || column.isInverse === true,
      ),
    })),
  };
}
