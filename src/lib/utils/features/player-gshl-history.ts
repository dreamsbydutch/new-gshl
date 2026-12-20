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
  const events = (summary?.events ?? []).flatMap((event) => {
    if (
      event.seasonId !== seasonId ||
      (event.type !== "draft" && event.type !== "signing")
    )
      return [];
    const team = summary?.teams.find((team) => team.id === event.teamId);
    return [
      {
        transactionId: event.id,
        kind: event.type,
        date: event.date,
        timeShown: "",
        description: team ? `${team.name} · ${event.detail}` : event.detail,
        teams: team ? [team] : [],
      },
    ];
  });
  // Draft summaries have day precision. Place the draft beneath timed moves on
  // the same day, and leave undated picks at the beginning of the season.
  return [...moves, ...events].sort(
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
    today: string;
    season: Pick<Season, "id" | "year" | "name">;
    days: readonly Pick<
      PlayerDayStatLine,
      "seasonId" | "weekId" | "gshlTeamId" | "date" | "GP" | "GS"
    >[];
    weeks: readonly Pick<Week, "id" | "weekType">[];
  },
) {
  const splits = [...summary.splits];
  const seasons = [...summary.seasons];
  let overlappingDays = 0;
  if (live) {
    const rosterDates = new Set<string>();
    const phaseWeeks = new Set(
      live.weeks
        .filter(
          (w) =>
            w.weekType === phase || (phase === "PO" && w.weekType === "LT"),
        )
        .map((w) => w.id),
    );
    const datesByTeam = new Map<
      string,
      { rostered: Set<string>; played: Set<string>; started: Set<string> }
    >();
    for (const day of live.days) {
      if (
        day.seasonId !== live.season.id ||
        !day.date ||
        day.date > live.today ||
        !phaseWeeks.has(day.weekId) ||
        !day.gshlTeamId
      )
        continue;
      const dates = datesByTeam.get(day.gshlTeamId) ?? {
        rostered: new Set<string>(),
        played: new Set<string>(),
        started: new Set<string>(),
      };
      dates.rostered.add(day.date);
      if (Number(day.GP) > 0) dates.played.add(day.date);
      if (Number(day.GS) > 0 && Number(day.GP) > 0) dates.started.add(day.date);
      datesByTeam.set(day.gshlTeamId, dates);
    }
    for (const [teamId, dates] of datesByTeam) {
      let lastRosterDate = "";
      for (const date of dates.rostered) {
        if (date > lastRosterDate) lastRosterDate = date;
        if (rosterDates.has(date)) overlappingDays++;
        rosterDates.add(date);
      }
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
          lastRosterDate:
            row.lastRosterDate && row.lastRosterDate > lastRosterDate
              ? row.lastRosterDate
              : lastRosterDate,
          stats: {
            ...row.stats,
            days: Math.max(Number(row.stats.days) || 0, dates.rostered.size),
            GP: Math.max(Number(row.stats.GP) || 0, dates.played.size),
            GS: Math.max(Number(row.stats.GS) || 0, dates.started.size),
          },
        };
      } else {
        splits.push({
          id: [live.season.id, phase, teamId].join(":"),
          seasonId: live.season.id,
          teamId,
          lastRosterDate,
          phase,
          stats: {
            days: dates.rostered.size,
            GP: dates.played.size,
            GS: dates.started.size,
          },
        });
      }
    }
    if (datesByTeam.size && !seasons.some((s) => s.id === live.season.id))
      seasons.push({ ...live.season, year: Number(live.season.year) });
  }
  return seasons
    .sort((a, b) => b.year - a.year)
    .map((season) => {
      const matches = (row: Pick<PlayerHistorySplit, "seasonId" | "phase">) =>
        row.seasonId === season.id && row.phase === phase;
      const teams = splits
        .filter(matches)
        .sort((a, b) =>
          (b.lastRosterDate ?? "").localeCompare(a.lastRosterDate ?? ""),
        );
      const total = summary.totals?.find(matches);
      const stats =
        teams.length === 1 ? { ...teams[0]!.stats } : sumHistoryStats(teams);
      if (live?.season.id === season.id && overlappingDays)
        stats.days = Number(stats.days) - overlappingDays;
      for (const [key, value] of Object.entries(total?.stats ?? {})) {
        if (value == null || value === "") continue;
        // Current team lines may include dates newer than the published total.
        stats[key] =
          live?.season.id === season.id && ["days", "GP", "GS"].includes(key)
            ? Math.max(Number(value), Number(stats[key]) || 0)
            : value;
      }
      return { season, stats, teams, hasData: !!total || teams.length > 0 };
    });
}

// Sum one level at a time. Ratings only apply to their published period.
export function sumHistoryStats(
  rows: readonly Pick<PlayerHistorySplit, "stats">[],
): PlayerHistorySplit["stats"] {
  const sums: Record<string, number> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.stats)) {
      if (
        ["Rating", "GAA", "SVP"].includes(key) ||
        value == null ||
        value === "" ||
        !Number.isFinite(Number(value))
      )
        continue;
      sums[key] = (sums[key] ?? 0) + Number(value);
    }
  }
  if (sums.SA && sums.SV != null) sums.SVP = sums.SV / sums.SA;
  if (sums.TOI && sums.GA != null) sums.GAA = (60 * sums.GA) / sums.TOI;
  return sums;
}
