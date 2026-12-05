import type {
  PlayerFranchiseDays,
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

/** Split aggregates already contain disjoint season/phase roster-day totals. */
export function playerFranchiseDays(
  summary: PlayerHistorySummary,
): PlayerFranchiseDays[] {
  const result = new Map<string, PlayerFranchiseDays>();
  for (const row of summary.splits) {
    if (row.phase !== "RS" && row.phase !== "PO") continue;
    const team = summary.teams.find((team) => team.id === row.teamId);
    const raw = row.stats.days;
    const days = raw == null ? 0 : Number(raw);
    if (!team?.franchiseId || !Number.isFinite(days) || days <= 0) continue;
    const existing = result.get(team.franchiseId);
    if (existing) existing.days += days;
    else
      result.set(team.franchiseId, {
        franchiseId: team.franchiseId,
        name: team.name,
        logoUrl: team.logoUrl,
        days,
      });
  }
  return [...result.values()].sort(
    (a, b) => b.days - a.days || a.franchiseId.localeCompare(b.franchiseId),
  );
}
