import { canonicalName } from "./player-directory";

const roles = ["C", "LW", "RW"] as const;
export function forwardRoleSeason(date: Date) {
  const start = date.getUTCFullYear() - (date.getUTCMonth() < 9 ? 1 : 0);
  return start * 10000 + start + 1;
}
type Role = (typeof roles)[number];
export type RoleGame = { id: number; date: string; role?: Role; draws: number };
export type GameFeed = {
  id: number;
  gameDate: string;
  gameState: string;
  rosterSpots: {
    playerId: number;
    positionCode: string;
    firstName: { default: string };
    lastName: { default: string };
  }[];
  plays: {
    typeDescKey: string;
    situationCode?: string;
    details?: { winningPlayerId?: number; losingPlayerId?: number };
  }[];
};

// A preview is a projected line, not a record of where a player skated.
// Require an unambiguous name on the actual game roster, never a season-wide fuzzy match.
export function forwardGames(feed: GameFeed, preview: string) {
  const lines = new Map<string, Role | null>();
  let remaining = 0;
  for (const raw of preview.split(/\r?\n/)) {
    const line = raw
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_]/g, "")
      .trim();
    if (!line) continue;
    if (/projected lineup$/i.test(line)) {
      remaining = 4;
      continue;
    }
    if (!remaining) continue;
    const names = line.split(/\s*(?:--|—|–)\s*/);
    if (names.length !== 3) {
      remaining = 0;
      continue;
    }
    remaining--;
    names.forEach((name, index) => {
      const key = canonicalName(name);
      lines.set(
        key,
        lines.has(key) ? null : (["LW", "C", "RW"] as const)[index],
      );
    });
  }
  const draws = new Map<number, number>();
  for (const play of feed.plays) {
    if (play.typeDescKey !== "faceoff" || play.situationCode !== "1551")
      continue;
    for (const id of [
      play.details?.winningPlayerId,
      play.details?.losingPlayerId,
    ]) {
      if (id) draws.set(id, (draws.get(id) ?? 0) + 1);
    }
  }
  const roster = feed.rosterSpots.map((p) => ({
    ...p,
    name: p.firstName.default + " " + p.lastName.default,
  }));
  const keys = roster.map((p) => canonicalName(p.name));
  return roster.flatMap((p, i) => {
    if (!["C", "L", "R", "F"].includes(p.positionCode)) return [];
    const key = keys[i];
    const role =
      keys.indexOf(key) === keys.lastIndexOf(key)
        ? (lines.get(key) ?? undefined)
        : undefined;
    return [
      {
        nhlApiId: String(p.playerId),
        name: p.name,
        game: {
          id: feed.id,
          date: feed.gameDate,
          role,
          draws: draws.get(p.playerId) ?? 0,
        },
      },
    ];
  });
}

// Center takes regular draws: three a game on average, or four in half of games.
export function takesDraws(draws: number, drawGames: number, games: number) {
  return games > 0 && (draws >= games * 3 || drawGames * 2 >= games);
}

export type RoleEvidence = ReturnType<typeof assessRoles>;
export function assessRoles(history: readonly RoleGame[]) {
  const games = [...new Map(history.map((g) => [g.id, g])).values()]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .slice(0, 60);
  const counts = { C: 0, LW: 0, RW: 0 };
  let centerDrawGames = 0;
  let allDrawGames = 0;
  let centerDraws = 0;
  let draws = 0;
  for (const game of games) {
    if (game.role) counts[game.role]++;
    draws += game.draws;
    if (game.role === "C") centerDraws += game.draws;
    if (game.draws >= 4) {
      allDrawGames++;
      if (game.role === "C") centerDrawGames++;
    }
  }
  // When lineup labels disagree, require a regular workload across all appearances.
  const sustainedDraws =
    draws >= games.length * 3 ||
    (allDrawGames >= 12 && allDrawGames * 2 >= games.length);
  const observed = counts.C + counts.LW + counts.RW;
  const evidence = {
    games: games.length,
    observed,
    counts,
    centerDrawGames,
    allDrawGames,
    draws,
    centerDraws,
    sustainedDraws,
    sourceDate: games[0]?.date ?? "",
  };
  const positions: Role[] = [];
  if (observed < 20 || observed < games.length * 0.7)
    return { ...evidence, positions, reason: "insufficient coverage" };
  const ranked = [...roles].sort((a, b) => counts[b] - counts[a]);
  const primary = ranked[0];
  const centerWork = takesDraws(centerDraws, centerDrawGames, counts.C);
  if (primary === "C" && !sustainedDraws && !centerWork)
    return { ...evidence, positions, reason: "center workload conflict" };
  for (const role of roles) {
    if (role === "C" && sustainedDraws) {
      positions.push(role);
      continue;
    }
    if (role !== primary && counts[role] < Math.max(5, observed * 0.15))
      continue;
    if (role === "C" && !centerWork) continue;
    positions.push(role);
  }
  if (counts[primary] <= observed * 0.5 && positions.length < 2)
    return { ...evidence, positions: [], reason: "unclear primary" };
  return { ...evidence, positions, reason: "supported" };
}
