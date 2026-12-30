import type { DatabaseRecord } from "../../integrations/data/records";
import { OFFICIAL_GOALIE_ACCOUNTING_EXCEPTIONS } from "./official-goalie-accounting-exceptions";

// These are division/captain opponents in the GSHL history, not NHL clubs.
// ATL ceased to be an NHL club before the first GSHL season.
const EXHIBITION_OPPONENTS = new Set([
  "ATL",
  "CEN",
  "MET",
  "PAC",
  "FOL",
  "TOE",
]);

const CLUB_ALIASES = new Map([
  ["TB", "TBL"],
  ["NJ", "NJD"],
  ["LA", "LAK"],
  ["SJ", "SJS"],
]);

function opponentCode(row: DatabaseRecord) {
  return String(row.opp ?? "")
    .trim()
    .replace(/^(?:@|vs\.?)\s*/i, "")
    .toUpperCase();
}

export function reviewedGoalieCounts(row: DatabaseRecord) {
  const opponent = opponentCode(row);
  const clubs = Array.isArray(row.nhlTeam)
    ? row.nhlTeam
    : typeof row.nhlTeam === "string"
      ? row.nhlTeam.split(",")
      : [];
  if (clubs.length !== 1 || typeof clubs[0] !== "string") return undefined;
  const club = clubs[0].trim().toUpperCase();
  const team = CLUB_ALIASES.get(club) ?? club;
  const opponentClub = CLUB_ALIASES.get(opponent) ?? opponent;
  return OFFICIAL_GOALIE_ACCOUNTING_EXCEPTIONS.find(
    (entry) =>
      row.date === entry.date &&
      team === entry.team &&
      opponentClub === entry.opponent &&
      (row.gameId === undefined || Number(row.gameId) === entry.gameId) &&
      (row.nhlPlayerId === undefined ||
        Number(row.nhlPlayerId) === entry.nhlPlayerId) &&
      Object.entries(entry.tuple).every(
        ([field, value]) =>
          (typeof row[field] === "number" ||
            (typeof row[field] === "string" && row[field].trim() !== "")) &&
          Number(row[field]) === value,
      ),
  )?.tuple;
}

export function assertLeagueGameSourceDays(
  rows: readonly DatabaseRecord[],
): void {
  const issues: string[] = [];
  for (const row of rows) {
    if (!(Number(row.GP) > 0)) continue;
    const label = `${row._id ?? row.id ?? row.playerId}/${String(row.date)}`;
    const opponent = opponentCode(row);
    if (
      Number(row.GP) > 1 ||
      (EXHIBITION_OPPONENTS.has(opponent) &&
        String(row.date).slice(0, 4) >= "2013")
    )
      issues.push(
        `${label}: non-league or multiple-game appearance (${opponent})`,
      );
    if (
      row.posGroup === "G" &&
      [row.GA, row.SV, row.SA].every(
        (v) => v !== null && v !== undefined && v !== "",
      )
    ) {
      if (
        Number(row.GA) + Number(row.SV) !== Number(row.SA) &&
        !reviewedGoalieCounts(row)
      )
        issues.push(`${label}: goalie SV + GA does not equal SA`);
    }
  }
  if (issues.length)
    throw Error(
      `Unvalidated player-day game inputs (${issues.length} issues). Resolve source eligibility/counting conflicts before rebuilding: ${issues.slice(0, 5).join("; ")}`,
    );
}
