import type {
  PlayerHistorySummary,
  PlayerHistorySplit,
} from "@gshl-lib/types/player-history";

export function gshlHistoryRows(
  summary: PlayerHistorySummary,
  phase: string,
): PlayerHistorySplit[] {
  return [...summary.seasons]
    .sort((a, b) => b.year - a.year)
    .flatMap((season) => {
      const rows = summary.splits.filter(
        (row) => row.seasonId === season.id && row.phase === phase,
      );
      return rows.length
        ? rows
        : [
            {
              id: `empty:${season.id}:${phase}`,
              seasonId: season.id,
              teamId: "",
              phase,
              stats: {},
            },
          ];
    });
}
