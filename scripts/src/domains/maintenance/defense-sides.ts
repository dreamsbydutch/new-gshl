import { canonicalName } from "./player-directory";
import type { GameFeed } from "./forward-roles";

export type DefenseSide = "LD" | "RD";
export type DefenseGame = { id: number; date: string; side?: DefenseSide };
export type DefenseRow = ReturnType<typeof assessDefense> & {
  nhlApiId: string;
  name: string;
};

// NHL previews list pairs left to right. Only players dressed as D count, so
// a two-man fourth line in an 11-forward lineup is never read as a pair.
export function defenseGames(feed: GameFeed, preview: string) {
  const sides = new Map<string, DefenseSide | null>();
  let listed = false;
  for (const raw of preview.split(/\r?\n/)) {
    const line = raw
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_]/g, "")
      .trim();
    if (/projected lineup$/i.test(line)) listed = true;
    else if (/^(scratched|injured|status report)/i.test(line)) listed = false;
    if (!listed) continue;
    const names = line.split(/\s*(?:--|—|–)\s*/);
    if (names.length !== 2) continue;
    names.forEach((name, index) => {
      const key = canonicalName(name);
      sides.set(key, sides.has(key) ? null : index ? "RD" : "LD");
    });
  }
  const roster = feed.rosterSpots.map((p) => ({
    ...p,
    name: p.firstName.default + " " + p.lastName.default,
  }));
  const keys = roster.map((p) => canonicalName(p.name));
  return roster.flatMap((p, i) => {
    if (p.positionCode !== "D") return [];
    const unique = keys.indexOf(keys[i]) === keys.lastIndexOf(keys[i]);
    return [
      {
        nhlApiId: String(p.playerId),
        name: p.name,
        game: {
          id: feed.id,
          date: feed.gameDate,
          side: unique ? (sides.get(keys[i]) ?? undefined) : undefined,
        },
      },
    ];
  });
}

export function assessDefense(history: readonly DefenseGame[]) {
  const games = [...new Map(history.map((g) => [g.id, g])).values()]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .slice(0, 60);
  const counts = { LD: 0, RD: 0 };
  for (const { side } of games) if (side) counts[side]++;
  return { games: games.length, observed: counts.LD + counts.RD, counts };
}

type Evidence = Pick<DefenseRow, "games" | "observed" | "counts">;
export type DefenseSelection = {
  sides: DefenseSide[];
  source: "current" | "history" | "provisional" | "shoots" | "none";
};

function shotSide(shoots: unknown): DefenseSide | undefined {
  return shoots === "L" ? "LD" : shoots === "R" ? "RD" : undefined;
}

// Sides follow the forward thresholds. The shooting side leads an even split,
// so LD/RD does not flip to RD/LD with every game.
function settledSides(row: Evidence | undefined, shoots: unknown) {
  if (!row || row.observed < 20 || row.observed < row.games * 0.7) return [];
  const { LD, RD } = row.counts;
  const edge = row.observed * 0.55;
  const lead: DefenseSide =
    LD >= edge
      ? "LD"
      : RD >= edge
        ? "RD"
        : (shotSide(shoots) ?? (LD >= RD ? "LD" : "RD"));
  const other = lead === "LD" ? "RD" : "LD";
  return row.counts[other] >= Math.max(12, row.observed * 0.3)
    ? [lead, other]
    : [lead];
}

export function selectDefenseSides(
  current: Evidence | undefined,
  prior: readonly (Evidence | undefined)[],
  shoots: unknown,
): DefenseSelection {
  const now = settledSides(current, shoots) as DefenseSide[];
  if (now.length) return { sides: now, source: "current" };
  const clear =
    current && current.observed >= 5 && current.observed >= current.games * 0.7
      ? (["LD", "RD"] as const).find(
          (side) => current.counts[side] >= current.observed * 0.6,
        )
      : undefined;
  for (const row of prior) {
    const past = settledSides(row, shoots) as DefenseSide[];
    if (!past.length) continue;
    if (clear && !past.includes(clear)) break;
    return { sides: past, source: "history" };
  }
  if (clear) return { sides: [clear], source: "provisional" };
  const side = shotSide(shoots);
  return side
    ? { sides: [side], source: "shoots" }
    : { sides: [], source: "none" };
}

export type DefenseProfile = {
  id: string;
  nhlApiId?: string | null;
  isActive?: boolean | null;
  posGroup?: string | null;
  handedness?: string | null;
  defenseSides?: string[] | null;
};

export function planDefenseUpdates(
  players: readonly DefenseProfile[],
  current: readonly DefenseRow[],
  prior: readonly (readonly DefenseRow[])[],
) {
  const index = (rows: readonly DefenseRow[]) =>
    new Map(rows.map((row) => [row.nhlApiId, row]));
  const now = index(current);
  const past = prior.map(index);
  const ids = new Map<string, number>();
  for (const p of players) {
    const id = p.nhlApiId?.trim();
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  const selections = players.flatMap((player) => {
    if (!player.isActive || player.posGroup !== "D") return [];
    const id = player.nhlApiId?.trim() ?? "";
    const row = ids.get(id) === 1 ? now.get(id) : undefined;
    const rows = ids.get(id) === 1 ? past.map((m) => m.get(id)) : [];
    return [{ player, ...selectDefenseSides(row, rows, player.handedness) }];
  });
  const updates = selections.flatMap(({ player, sides }) => {
    const before = player.defenseSides ?? [];
    return sides.length && before.join("/") !== sides.join("/")
      ? [{ id: player.id, before, data: { defenseSides: [...sides] } }]
      : [];
  });
  return { selections, updates };
}
