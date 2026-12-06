import type { PlayerDayStatLine, Week, Season } from "@gshl-types";
import type {
  PlayerHistorySummary,
  PlayerHistorySplit,
  PlayerTransaction,
} from "@gshl-lib/types/player-history";

export function seasonPlayerTransactions(
  seasonId: string | undefined,
  moves: readonly PlayerTransaction[],
  summary?: Pick<PlayerHistorySummary, "teams" | "events">,
) {
  const picks = (summary?.events ?? [])
    .filter((event) => event.type === "draft" && event.seasonId === seasonId)
    .map((event) => ({
      transactionId: event.id,
      kind: "draft" as const,
      date: event.date,
      timeShown: "",
      description: `${summary?.teams.find((team) => team.id === event.teamId)?.name ?? "Unknown team"} · ${event.detail}`,
    }));
  // Draft summaries have day precision. Place the draft beneath timed moves on
  // the same day, and leave undated picks at the beginning of the season.
  return [...moves, ...picks].sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      Number(a.kind === "draft") - Number(b.kind === "draft") ||
      b.transactionId.localeCompare(a.transactionId),
  );
}

export function gshlHistoryRows(
  summary: PlayerHistorySummary,
  phase: string,
  live?: {
    season: Pick<Season, "id" | "year" | "name">;
    days: readonly Pick<
      PlayerDayStatLine,
      "seasonId" | "weekId" | "gshlTeamId" | "date" | "GP" | "GS"
    >[];
    weeks: readonly Pick<Week, "id" | "weekType">[];
  },
): PlayerHistorySplit[] {
  const splits = [...summary.splits];
  const seasons = [...summary.seasons];
  if (live) {
    const phaseWeeks = new Set(
      live.weeks.filter((w) => w.weekType === phase).map((w) => w.id),
    );
    const datesByTeam = new Map<
      string,
      { played: Set<string>; started: Set<string> }
    >();
    for (const day of live.days) {
      if (
        day.seasonId !== live.season.id ||
        !phaseWeeks.has(day.weekId) ||
        !day.gshlTeamId
      )
        continue;
      const dates = datesByTeam.get(day.gshlTeamId) ?? {
        played: new Set<string>(),
        started: new Set<string>(),
      };
      if (Number(day.GP) > 0) dates.played.add(day.date);
      if (Number(day.GS) > 0 && Number(day.GP) > 0) dates.started.add(day.date);
      datesByTeam.set(day.gshlTeamId, dates);
    }
    for (const [teamId, dates] of datesByTeam) {
      const index = splits.findIndex(
        (r) =>
          r.teamId === teamId &&
          r.seasonId === live.season.id &&
          r.phase === phase,
      );
      if (index >= 0) {
        const row = splits[index]!;
        splits[index] = {
          ...row,
          stats: {
            ...row.stats,
            GP: Math.max(Number(row.stats.GP) || 0, dates.played.size),
            GS: Math.max(Number(row.stats.GS) || 0, dates.started.size),
          },
        };
      } else {
        splits.push({
          id: [live.season.id, phase, teamId].join(":"),
          seasonId: live.season.id,
          teamId,
          phase,
          stats: { GP: dates.played.size, GS: dates.started.size },
        });
      }
    }
    if (datesByTeam.size && !seasons.some((s) => s.id === live.season.id))
      seasons.push({ ...live.season, year: Number(live.season.year) });
  }
  return seasons
    .sort((a, b) => b.year - a.year)
    .flatMap((season) => {
      const rows = splits.filter(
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
