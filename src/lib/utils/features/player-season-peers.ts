import {
  peerNumber as numericStat,
  peerRank,
  type PeerField,
} from "./nhl-peer-index";
import { rankMetric } from "./nhl-period-ranks";
import { mostGamesByPosition, sampleStatus } from "../domain/sample-status";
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
    (row) => gshlPerformanceRating(row, "playerTotalStatLines", season),
    (row) => row.GS,
  );
}

export function nhlSeasonPeerSnapshot(
  totals: readonly PlayerNHLStatLine[],
  playerId: string,
  season: Season | undefined,
  fields?: readonly PeerField[],
) {
  const played = totals.filter(
    (row) => row.seasonId === season?.id && Number(row.GP) > 0,
  );
  const player = played.find((row) => row.playerId === playerId);
  // The stored index sorts games ascending, so the last value is the most.
  const mostGames = fields
    ? (fields.find((entry) => entry.field === "GP")?.values.at(-1) ?? 0)
    : (mostGamesByPosition(played).get(String(player?.posGroup)) ?? 0);
  const ranked = (row: PlayerNHLStatLine) =>
    sampleStatus(row.GP, mostGames) === "qualified"
      ? numericStat(row.seasonRating)
      : null;
  const snapshot = compareSeasonPeers(
    played,
    playerId,
    season,
    ranked,
    (row) => row.GP,
    fields,
  );
  const value = numericStat(player?.seasonRating);
  if (!snapshot || snapshot.rating || value === null || !mostGames)
    return snapshot;
  // A provisional sample keeps its grade without a rank.
  return { ...snapshot, rating: { value, rank: null, count: null } };
}

function compareSeasonPeers<T extends PlayerNHLStatLine | PlayerTotalStatLine>(
  regular: readonly T[],
  playerId: string,
  season: Season | undefined,
  rating: (row: T) => number | null,
  appearances: (row: T) => string,
  fields?: readonly PeerField[],
) {
  const player = regular.find((row) => row.playerId === playerId);
  if (!season || !player) return null;
  const peers = regular.filter((row) => row.posGroup === player.posGroup);
  const compare = (
    field: string,
    read: (row: T) => number | null,
    inverse = false,
  ) => {
    if (fields) return peerRank(fields, field, read(player), inverse);
    return rankMetric(read(player), peers.map(read), inverse);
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
    position: player.posGroup,
    appearanceRank: compare("GP", (row) => numericStat(appearances(row))),
    appearances: appearances(player),
    rating: compare("seasonRating", rating),
    categories: columns.map((column) => ({
      ...column,
      result: compare(
        column.field,
        (row) => numericStat(row[column.field]),
        column.field === "GA" || column.isInverse === true,
      ),
    })),
  };
}
