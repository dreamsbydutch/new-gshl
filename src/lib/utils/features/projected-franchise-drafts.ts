import type {
  Contract,
  DraftPick,
  Franchise,
  Matchup,
  Team,
  TeamSeasonStatLine,
} from "@gshl-types";
import { transferableContractKind } from "../domain/contracts";

type Club = Pick<Franchise, "id" | "ownerId">;
type ClubTeam = Pick<Team, "id" | "franchiseId">;
type Standing = Pick<TeamSeasonStatLine, "gshlTeamId" | "overallRk">;
type Game = Pick<
  Matchup,
  | "weekId"
  | "homeTeamId"
  | "awayTeamId"
  | "gameType"
  | "isComplete"
  | "homeWin"
  | "awayWin"
  | "homeScore"
  | "awayScore"
>;

// Rules 7.3–7.6. Inside an unresolved placement group, keep reverse standings order.
export function projectedFranchiseOrder(
  clubs: Club[],
  teams: ClubTeam[],
  standings: Standing[],
  weeks: string[],
  games: Game[],
) {
  const franchise = new Map(teams.map((t) => [t.id, t.franchiseId]));
  const ranks = new Map(
    standings
      .filter((s) => Number(s.overallRk) > 0)
      .map((s) => [franchise.get(s.gshlTeamId), Number(s.overallRk)]),
  );
  const order = [...clubs].sort(
    (a, b) =>
      (ranks.get(b.id) ?? 0) - (ranks.get(a.id) ?? 0) ||
      a.id.localeCompare(b.id),
  );
  const group = new Map<string, number>();
  const set = (team: string, position: number) => {
    const id = franchise.get(team);
    if (id) group.set(id, position);
  };
  const tier = (team: string) => group.get(franchise.get(team) ?? "");
  const pair = (g: Game, slot: number) => {
    set(g.homeTeamId, slot);
    set(g.awayTeamId, slot);
    if (g.isComplete && Boolean(g.homeWin) !== Boolean(g.awayWin))
      set(g.homeWin ? g.awayTeamId : g.homeTeamId, slot + 1);
  };
  const at = (index: number) => games.filter((g) => g.weekId === weeks[index]);
  const first = at(0);
  const nonPlayoff = first
    .filter((g) => g.gameType === "LT")
    .flatMap((g) => [g.homeTeamId, g.awayTeamId])
    .sort(
      (a, b) =>
        (ranks.get(franchise.get(b)) ?? 0) - (ranks.get(franchise.get(a)) ?? 0),
    );
  for (const g of first) {
    if (g.gameType === "QF") {
      set(g.homeTeamId, 7);
      set(g.awayTeamId, 7);
      if (g.isComplete && Boolean(g.homeWin) !== Boolean(g.awayWin))
        set(g.homeWin ? g.homeTeamId : g.awayTeamId, 11);
    }
    if (g.gameType === "LT") {
      set(g.homeTeamId, 1);
      set(g.awayTeamId, 1);
      if (
        nonPlayoff.length === 6 &&
        nonPlayoff.every((t) => ranks.has(franchise.get(t))) &&
        !nonPlayoff.slice(0, 2).includes(g.homeTeamId) &&
        !nonPlayoff.slice(0, 2).includes(g.awayTeamId) &&
        g.isComplete &&
        Boolean(g.homeWin) !== Boolean(g.awayWin)
      )
        set(g.homeWin ? g.awayTeamId : g.homeTeamId, 5);
    }
  }
  for (const g of at(1)) {
    if (g.gameType === "SF") {
      set(g.homeTeamId, 11);
      set(g.awayTeamId, 11);
      continue;
    }
    if (g.gameType !== "LT") continue;
    const slot = tier(g.homeTeamId);
    if (
      (slot === 1 || slot === 7) &&
      tier(g.awayTeamId) === slot &&
      g.isComplete &&
      Boolean(g.homeWin) !== Boolean(g.awayWin)
    )
      set(g.homeWin ? g.awayTeamId : g.homeTeamId, slot + 2);
  }
  for (const g of at(2)) {
    if (g.gameType === "F") {
      set(g.homeTeamId, 13);
      set(g.awayTeamId, 13);
      if (g.isComplete && Boolean(g.homeWin) !== Boolean(g.awayWin))
        set(g.homeWin ? g.homeTeamId : g.awayTeamId, 14);
      continue;
    }
    if (g.gameType !== "LT") continue;
    const slot = tier(g.homeTeamId);
    if (slot === undefined || slot !== tier(g.awayTeamId)) continue;
    if (slot !== 5) {
      pair(g, slot);
      continue;
    }
    // The 5/6 placement spans two weeks; orient both scores to the same team.
    const previous = at(1).find(
      (p) =>
        p.gameType === "LT" &&
        [p.homeTeamId, p.awayTeamId].includes(g.homeTeamId) &&
        [p.homeTeamId, p.awayTeamId].includes(g.awayTeamId),
    );
    if (
      !g.isComplete ||
      !previous?.isComplete ||
      previous.homeScore == null ||
      previous.awayScore == null ||
      g.homeScore == null ||
      g.awayScore == null
    )
      continue;
    const margin =
      (previous.homeScore - previous.awayScore) *
        (previous.homeTeamId === g.homeTeamId ? 1 : -1) +
      g.homeScore -
      g.awayScore;
    if (margin !== 0) set(margin > 0 ? g.awayTeamId : g.homeTeamId, 6);
  }
  return order.sort((a, b) => (group.get(a.id) ?? 1) - (group.get(b.id) ?? 1));
}

type Issued = Pick<
  DraftPick,
  | "id"
  | "round"
  | "pick"
  | "gshlTeamId"
  | "originalTeamId"
  | "isSigning"
  | "playerId"
>;
type InventoryPick = Issued & { projectedFranchiseId?: string };
export function franchiseDraftInventory(
  startDate: string,
  order: Club[],
  teams: ClubTeam[],
  issued: Issued[],
  contracts: Pick<
    Contract,
    | "playerId"
    | "ownerId"
    | "startDate"
    | "expiryDate"
    | "contractType"
    | "expiryStatus"
  >[],
): InventoryPick[] {
  const byTeam = new Map(teams.map((t) => [t.id, t.franchiseId]));
  const origin = (p: Issued) => byTeam.get(p.originalTeamId ?? p.gshlTeamId);
  const rank = new Map(order.map((f, i) => [f.id, i]));
  const slots = new Set(issued.map((p) => Number(p.round) + "-" + origin(p)));
  const result: InventoryPick[] = issued.map((p) => ({ ...p }));
  for (let round = 1; round <= 15; round++) {
    for (const club of order) {
      if (slots.has(round + "-" + club.id)) continue;
      result.push({
        id: "projection-" + startDate.slice(0, 4) + "-" + club.id + "-" + round,
        projectedFranchiseId: club.id,
        gshlTeamId: "",
        round: String(round),
        pick: "",
        playerId: null,
        isSigning: false,
      });
    }
  }
  const seed = (p: InventoryPick) =>
    rank.get(p.projectedFranchiseId ?? origin(p) ?? "") ?? order.length;
  result.sort(
    (a, b) =>
      Number(a.round) - Number(b.round) ||
      (Number(a.round) > 1 && Number(a.round) % 2 === 1 ? -1 : 1) *
        (seed(a) - seed(b)),
  );
  // Reserve each keeper once, from the current holder's latest available slot.
  const reserved = new Set(
    issued.filter((p) => p.isSigning).map((p) => p.playerId),
  );
  const keepers = new Map<string, Set<string>>();
  for (const c of contracts) {
    if (
      !transferableContractKind(c) ||
      c.startDate > startDate ||
      c.expiryDate < startDate ||
      reserved.has(c.playerId)
    )
      continue;
    const ids = keepers.get(c.ownerId) ?? new Set<string>();
    ids.add(c.playerId);
    keepers.set(c.ownerId, ids);
  }
  const owners = new Map(order.map((f) => [f.id, f.ownerId]));
  for (const p of [...result].reverse()) {
    if (p.isSigning || p.playerId) continue;
    const ids = keepers.get(
      owners.get(p.projectedFranchiseId ?? byTeam.get(p.gshlTeamId) ?? "") ??
        "",
    );
    const id = ids?.values().next().value;
    if (id && ids) {
      p.isSigning = true;
      p.playerId = id;
      ids.delete(id);
    }
  }
  return result;
}
