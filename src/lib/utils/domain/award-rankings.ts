import type { AwardTotal } from "../../types/awards-ui";
import { gshlPerformanceRating, hasPeriodGrade } from "./gshl-performance-rating";
export const awardRanks = {
  hart: "hartRk",
  norris: "norrisRk",
  vezina: "vezinaRk",
  calder: "calderRk",
  gmoy: "GMOYRk",
  jackAdams: "jackAdamsRk",
} as const;

export const rankedAwardKeys = Object.keys(
  awardRanks,
) as (keyof typeof awardRanks)[];

type RankRow = Record<string, unknown>;

function noOpenPicks(row: RankRow) {
  if (row.calderRating != null || typeof row.draftMeritSnapshot !== "string")
    return false;
  try {
    const snapshot = JSON.parse(row.draftMeritSnapshot) as {
      picks?: unknown;
    } | null;
    return Array.isArray(snapshot?.picks) && snapshot.picks.length === 0;
  } catch {
    return false;
  }
}

/** A missing rank cannot promote the next team or erase a saved podium. */
export function rankedTeamPodiums(
  rows: readonly RankRow[],
  owners: ReadonlyMap<string, string>,
) {
  const teams = rows.map((row) => ({
    row,
    teamId:
      typeof row.gshlTeamId === "string" || typeof row.gshlTeamId === "number"
        ? String(row.gshlTeamId).trim()
        : "",
    overallRk: row.overallRk,
    conferenceRk: row.conferenceRk,
  }));
  const complete =
    teams.length >= 2 &&
    teams.length === owners.size &&
    new Set(teams.map((t) => t.teamId)).size === teams.length &&
    new Set(owners.values()).size === teams.length &&
    teams.every((t) => t.teamId && owners.get(t.teamId)?.trim());

  function select(key: keyof typeof awardRanks) {
    if (!complete) return null;
    const candidates: Array<(typeof teams)[number] & { rank: number }> = [];
    for (const team of teams) {
      const value = team.row[awardRanks[key]];
      if (key === "calder" && value == null && noOpenPicks(team.row)) continue;
      const rank = positiveRank(value);
      if (!rank) return null;
      candidates.push({ ...team, rank });
    }
    candidates.sort((a, b) => a.rank - b.rank || compareAwardTeams(a, b));
    // Competition ranks allow 1, 1, 3 but never 1, 3 or 1, 1, 2.
    if (
      !candidates.length ||
      candidates.some(
        (t, i) => t.rank !== i + 1 && t.rank !== candidates[i - 1]?.rank,
      )
    )
      return null;
    return {
      winnerId: candidates[0]!.teamId,
      nomineeIds: candidates.slice(1, 3).map((t) => t.teamId),
    };
  }
  return {
    hart: select("hart"),
    norris: select("norris"),
    vezina: select("vezina"),
    calder: select("calder"),
    jackAdams: select("jackAdams"),
    gmoy: select("gmoy"),
  };
}

export function positiveRank(value: unknown) {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function compareAwardTeams(
  a: { teamId: string; overallRk?: unknown; conferenceRk?: unknown },
  b: typeof a,
) {
  const order = (v: unknown) => positiveRank(v) ?? Number.MAX_SAFE_INTEGER;
  return (
    order(a.overallRk) - order(b.overallRk) ||
    order(a.conferenceRk) - order(b.conferenceRk) ||
    a.teamId.localeCompare(b.teamId)
  );
}

const numeric = (value: unknown): number | null =>
  value === null ||
  value === undefined ||
  value === "" ||
  !Number.isFinite(Number(value))
    ? null
    : Number(value);

/** Player trophies follow the displayed grade. Stored totals keep the raw
 * contribution in Rating, which breaks ties between equal grades. */
export function playerAwardGrade(row: Record<string, unknown>) {
  return hasPeriodGrade(row, "playerTotalStatLines")
    ? gshlPerformanceRating(row, "playerTotalStatLines")
    : numeric(row.Rating);
}

export const playerRaces = [
  "crosby",
  "lidstrom",
  "brodeur",
  "gretzky",
  "ovechkin",
  "connSmythe",
] as const;
export function playerCandidates(
  key: (typeof playerRaces)[number],
  playerTotals: readonly AwardTotal[],
  seasonId: string,
) {
  return playerTotals
    .filter(
      (r) =>
        r.seasonId === seasonId &&
        r.seasonType === (key === "connSmythe" ? "PO" : "RS") &&
        Number(r.GP) > 0,
    )
    .flatMap((row) => {
      if (key === "lidstrom" && !row.nhlPos?.includes("D")) return [];
      if (
        key === "brodeur" &&
        row.posGroup !== "G" &&
        !row.nhlPos?.includes("G")
      )
        return [];
      const value = numeric(
        key === "ovechkin" ? row.G : key === "gretzky" ? row.P : row.Rating,
      );

      return value === null
        ? []
        : [{ row, value, tie: numeric(row.Rating) ?? -Infinity }];
    })
    .sort(
      (a, b) =>
        b.value - a.value ||
        b.tie - a.tie ||
        a.row.playerId.localeCompare(b.row.playerId),
    );
}
export const finalistCount = 4;
