import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import {
  assessRoles,
  forwardGames,
  type GameFeed,
  type RoleGame,
} from "../../domains/maintenance/forward-roles";
import {
  assessDefense,
  defenseGames,
  type DefenseGame,
} from "../../domains/maintenance/defense-sides";
import {
  fetchSeasonGames,
  HockeyDataCache,
  type OfficialGame,
} from "./game-value-source";
import { loadPreviews } from "./position-previews";

export const defaultRoleRoot = fileURLToPath(
  new URL("../../../../.local-data/forward-roles", import.meta.url),
);
export async function collectForwardRoles(
  season: number,
  root: string,
  asOf: Date,
  offline = false,
  gameCache?: string,
) {
  const day = asOf.toISOString().slice(0, 10);
  const cache = new HockeyDataCache(gameCache ?? join(root, "games"), offline);
  const schedule = await fetchSeasonGames(
    offline && gameCache
      ? cache
      : new HockeyDataCache(join(root, "schedule", day), offline),
    season,
    2,
  );
  const games = schedule.filter((g) => g.gameDate < day);
  return collectScheduledForwardRoles(season, root, games, cache, offline);
}

export async function collectScheduledForwardRoles(
  season: number,
  root: string,
  games: readonly OfficialGame[],
  cache: HockeyDataCache,
  offline = false,
) {
  // Before opening night there is no evidence to replace existing positions.
  if (!games.length)
    return { season, games: 0, previews: 0, players: [], defense: [] };
  const directory = join(root, "position-previews");
  const previews = offline
    ? new Map<number, string>()
    : await loadPreviews(
        directory,
        games.map((g) => g.id),
      );
  const players = new Map<string, { name: string; history: RoleGame[] }>();
  const defense = new Map<string, { name: string; history: DefenseGame[] }>();
  for (const g of games) {
    if (offline) {
      try {
        previews.set(
          g.id,
          await readFile(join(directory, g.id + ".txt"), "utf8"),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    const feed = await cache.json<GameFeed>(
      "https://api-web.nhle.com/v1/gamecenter/" + g.id + "/play-by-play",
    );
    if (
      feed.id !== g.id ||
      feed.gameDate !== g.gameDate ||
      !["OFF", "FINAL"].includes(feed.gameState)
    )
      throw Error("Unexpected game feed " + g.id);
    for (const { nhlApiId, name, game } of forwardGames(
      feed,
      previews.get(g.id) ?? "",
    )) {
      const player = players.get(nhlApiId) ?? { name, history: [] };
      player.history.push(game);
      players.set(nhlApiId, player);
    }
    for (const { nhlApiId, name, game } of defenseGames(
      feed,
      previews.get(g.id) ?? "",
    )) {
      const player = defense.get(nhlApiId) ?? { name, history: [] };
      player.history.push(game);
      defense.set(nhlApiId, player);
    }
  }
  return {
    season,
    games: games.length,
    previews: previews.size,
    players: [...players].map(([nhlApiId, { name, history }]) => ({
      nhlApiId,
      name,
      ...assessRoles(history),
    })),
    defense: [...defense].map(([nhlApiId, { name, history }]) => ({
      nhlApiId,
      name,
      ...assessDefense(history),
    })),
  };
}
