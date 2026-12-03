import type { PlayerHistoryEvent } from "../../src/lib/types/player-history";

export function nextDate(date: string): string {
  const instant = new Date(`${date}T00:00:00Z`);
  instant.setUTCDate(instant.getUTCDate() + 1);
  return instant.toISOString().slice(0, 10);
}

/** Departure candidates are verified against a subsequent team snapshot by the query. */
export function playerRosterEvents(
  rows: readonly {
    _id: string;
    date: string;
    gshlTeamId: string;
    ADD?: unknown;
  }[],
  seasonId: string,
) {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const present = new Set(rows.map((row) => `${row.gshlTeamId}:${row.date}`));
  const events: PlayerHistoryEvent[] = [];
  const departures: { teamId: string; date: string }[] = [];
  for (const row of ordered) {
    if (Number(row.ADD) > 0)
      events.push({
        id: `add:${row._id}`,
        seasonId,
        date: row.date,
        type: "add",
        teamId: row.gshlTeamId,
        detail: "Added to roster",
      });
    const date = nextDate(row.date);
    if (!present.has(`${row.gshlTeamId}:${date}`))
      departures.push({ teamId: row.gshlTeamId, date });
  }
  return { events, departures };
}
