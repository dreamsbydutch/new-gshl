import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import type { Contract, Player, UfaCatalog } from "../../src/lib/types";
import { groupByKey } from "../../src/lib/utils/core/array";
import { buildUfaCatalogCandidates } from "../../src/lib/utils/features/ufa";
import { storedList } from "./storedLists";
import type { FreeAgentRow } from "./types/storedLists";
import {
  loadLatestNhlStats,
  loadUfaLeague,
  loadUfaMarket,
  loadUfaSeasons,
} from "./ufaCatalog";
import {
  UFA_CONTRACT_FIELDS,
  UFA_PLAYER_FIELDS,
  projectUfaLeague,
  projectUfaRows,
  projectUfaSeasons,
  projectUfaStats,
} from "./ufaCatalogView";

type UfaSeasons = Awaited<ReturnType<typeof loadUfaSeasons>>;

/** Work out every free agent from the live tables. */
export async function computeFreeAgents(
  db: DatabaseReader,
  { seasons, allOrderedSeasons, signingSeason }: UfaSeasons,
): Promise<FreeAgentRow[]> {
  if (!signingSeason) return [];
  const market = await loadUfaMarket(db);
  const publicSeasons = projectUfaSeasons(seasons);
  const contracts = projectUfaRows<Contract>(
    market.contracts,
    UFA_CONTRACT_FIELDS,
  );
  const players = buildUfaCatalogCandidates({
    players: projectUfaRows<Player>(market.players, [
      "id",
      ...UFA_PLAYER_FIELDS,
    ]),
    signingSeason: publicSeasons.find(({ id }) => id === signingSeason._id)!,
    seasons: publicSeasons,
    contracts,
    ownerId: undefined,
    groups: [],
    offers: [],
  }).map(({ player }) => player);
  const stats = new Map(
    projectUfaStats(
      await loadLatestNhlStats(
        db,
        allOrderedSeasons,
        signingSeason,
        players.map(({ id }) => id),
      ),
    ).map((row) => [String(row.playerId), row]),
  );
  const contractsByPlayer = groupByKey(contracts, (row) =>
    String(row.playerId),
  );
  return players.map((player) => ({
    playerId: player.id as Id<"players">,
    player: { ...player },
    stats: stats.get(player.id) ?? null,
    contracts: (contractsByPlayer.get(player.id) ?? []).map((row) => ({
      ...row,
    })),
  }));
}

/**
 * The free agency catalog for one viewer: the shared stored list plus that
 * viewer's own contracts, which decide what they can afford. A list built for
 * another signing season is ignored.
 */
export async function readUfaCatalog(
  db: DatabaseReader,
  viewerOwnerId: Id<"owners"> | null,
): Promise<UfaCatalog> {
  const seasons = await loadUfaSeasons(db);
  const list = await storedList(db, "freeAgents");
  const [rows, league, owned] = await Promise.all([
    list && list.seasonId === seasons.signingSeason?._id
      ? db.query("freeAgents").collect()
      : computeFreeAgents(db, seasons),
    loadUfaLeague(db, seasons.signingSeason),
    viewerOwnerId
      ? db
          .query("contracts")
          .withIndex("by_ownerId", (q) => q.eq("ownerId", viewerOwnerId))
          .collect()
      : [],
  ]);
  const listed = new Set<string>(rows.map((row) => row.playerId));
  return {
    ...projectUfaLeague(league),
    seasons: projectUfaSeasons(seasons.seasons),
    players: rows.map((row) => row.player) as unknown as UfaCatalog["players"],
    nhlStats: rows.flatMap((row) =>
      row.stats ? [row.stats] : [],
    ) as unknown as UfaCatalog["nhlStats"],
    contracts: [
      ...(rows.flatMap((row) => row.contracts) as unknown as Contract[]),
      // A free agent's past contracts are already in the list.
      ...projectUfaRows<Contract>(
        owned.filter((row) => !listed.has(row.playerId)),
        UFA_CONTRACT_FIELDS,
      ),
    ],
  };
}
