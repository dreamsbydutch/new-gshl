import type {
  DraftHistoryPick,
  DraftHistorySeason,
} from "../../types/draft-history";
import type { GSHLTeam } from "../../types/database";

export function matchesDraftPick(
  pick: Pick<DraftHistoryPick, "name" | "pick" | "round">,
  search: string,
) {
  const term = search.trim().toLowerCase();
  if (/^#?\d+$/.test(term)) return pick.pick === Number(term.replace("#", ""));
  const round = /^(?:r|round)\s*(\d+)$/.exec(term);
  if (round) return Number(pick.round) === Number(round[1]);
  return pick.name.toLowerCase().includes(term);
}

type OwnerTeam = Pick<
  GSHLTeam,
  "id" | "ownerId" | "ownerFirstName" | "ownerLastName" | "name"
>;

export function draftStandings(
  seasons: Pick<DraftHistorySeason, "complete" | "standings">[],
  teams: OwnerTeam[],
) {
  const byTeam = new Map(teams.map((team) => [team.id, team]));
  const owners = new Map<
    string,
    { name: string; scores: number[]; podiums: number }
  >();
  for (const { complete, standings } of seasons) {
    if (!complete || !standings || standings.length < 2) continue;
    for (const { teamId, rank } of standings) {
      const team = byTeam.get(teamId);
      if (!team?.ownerId) continue;
      const owner = owners.get(team.ownerId) ?? {
        name:
          [team.ownerFirstName, team.ownerLastName].filter(Boolean).join(" ") ||
          (team.name ?? "Unknown owner"),
        scores: [] as number[],
        podiums: 0,
      };
      const points = standings.reduce(
        (sum, other) =>
          sum +
          (other.teamId === teamId
            ? 0
            : other.rank > rank
              ? 1
              : other.rank === rank
                ? 0.5
                : 0),
        0,
      );
      owner.scores.push(points / (standings.length - 1));
      if (rank <= 3) owner.podiums++;
      owners.set(team.ownerId, owner);
    }
  }
  const rows = Array.from(owners, ([id, { name, scores, podiums }]) => ({
    id,
    name,
    podiums,
    drafts: scores.length,
    score:
      Math.round(
        (1000 * scores.reduce((sum, value) => sum + value, 0)) / scores.length,
      ) / 10,
  })).sort(
    (a, b) =>
      b.score - a.score || b.drafts - a.drafts || a.name.localeCompare(b.name),
  );
  return rows.map((row) => ({
    ...row,
    rank: rows.findIndex((entry) => entry.score === row.score) + 1,
  }));
}
