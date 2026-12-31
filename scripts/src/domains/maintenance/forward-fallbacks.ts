import type { DefenseRow } from "./defense-sides";
import { assessRoles, takesDraws, type RoleEvidence } from "./forward-roles";

export type ForwardRole = RoleEvidence["positions"][number];
export type ForwardRow = RoleEvidence & { nhlApiId: string; name: string };
export type RoleReport = {
  season: number;
  games: number;
  previews: number;
  players: ForwardRow[];
  defense?: DefenseRow[];
};
export type RoleSelection = ForwardRow & {
  source:
    | "current"
    | "history"
    | "provisional"
    | "AHL"
    | "OHL"
    | "WHL"
    | "QMJHL"
    | "profile"
    | "puckpedia"
    | "held";
  evidenceSeason: number;
  currentGames: number;
  currentReason: string;
};
export function singleRole(value: unknown): ForwardRole | undefined {
  switch (value) {
    case "C":
      return "C";
    case "LW":
    case "L":
      return "LW";
    case "RW":
    case "R":
      return "RW";
  }
}

// A thin sample can still show one clear role, but never more than one.
function clearRole(row: ForwardRow): ForwardRole | undefined {
  if (row.observed < 5 || row.observed < row.games * 0.7) return;
  return (["C", "LW", "RW"] as const).find(
    (role) =>
      row.counts[role] >= row.observed * 0.6 &&
      (role !== "C" ||
        takesDraws(row.centerDraws, row.centerDrawGames, row.counts.C)),
  );
}

export function selectNhlRole(
  season: number,
  nhlApiId: string,
  current: ForwardRow | undefined,
  prior: ReadonlyMap<number, ReadonlyMap<string, ForwardRow>>,
): RoleSelection {
  const row = current ?? { ...assessRoles([]), nhlApiId, name: "" };
  const info = {
    currentGames: row.games,
    currentReason: current?.reason ?? "no games",
  };
  if (row.reason === "supported" && row.positions.length)
    return { ...row, ...info, source: "current", evidenceSeason: season };
  const held: RoleSelection = {
    ...row,
    ...info,
    source: "held",
    evidenceSeason: season,
  };
  const role = clearRole(row);
  for (const year of [season - 10001, season - 20002]) {
    const previous = prior.get(year)?.get(nhlApiId);
    if (previous?.reason !== "supported" || !previous.positions.length)
      continue;
    // Neither a stale role nor a handful of games should settle a role change.
    if (role && !previous.positions.includes(role))
      return { ...held, reason: "season conflict" };
    return { ...previous, ...info, source: "history", evidenceSeason: year };
  }
  if (!role) return held;
  return {
    ...held,
    positions: [role],
    reason: "supported",
    source: "provisional",
  };
}

export function fallbackRole(
  row: RoleSelection,
  source: "AHL" | "OHL" | "WHL" | "QMJHL" | "profile" | "puckpedia",
  value: unknown,
): RoleSelection {
  const role = singleRole(value);
  if (row.source !== "held" || !role) return row;
  // A listed center should not overrule repeated games without draws.
  if (
    role === "C" &&
    row.games >= 5 &&
    !takesDraws(row.draws, row.allDrawGames, row.games)
  )
    return row;
  return { ...row, reason: "supported", source, positions: [role] };
}
