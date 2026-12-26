import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { selectSeasonScope } from "../../src/lib/utils/domain/season-scope";
import {
  getTorontoDate,
  tradeSigningDay,
  transferableContractKind as transferableKind,
} from "../../src/lib/utils/domain/contracts";
import { tradeDraftWindow } from "../../src/lib/utils/domain/trade-draft-window";
import { SALARY_CAP } from "../../src/lib/utils/domain/constants";
import { toUtcTimestamp, utcTimestampToDateKey as day } from "./timestamps";

export type TradeRequest = {
  seasonId: Id<"seasons">;
  teamAId: Id<"teams">;
  teamBId: Id<"teams">;
  effectiveDate: string;
  playerIdsA: Id<"players">[];
  playerIdsB: Id<"players">[];
  pickIdsA: Id<"draftPicks">[];
  pickIdsB: Id<"draftPicks">[];
  notes: string;
};
type Ctx = QueryCtx | MutationCtx;
export function tradeCalendar(seasons: Doc<"seasons">[]) {
  return selectSeasonScope(seasons)
    .map((s) => {
      const draftTime = toUtcTimestamp(s.draftStartAt);
      return {
        id: s._id,
        name: s.name,
        startDate: day(s.startDate) ?? "",
        endDate: day(s.endDate) ?? "",
        draftStartAt:
          draftTime === null ? null : new Date(draftTime).toISOString(),
      };
    })
    .filter((s) => s.startDate && s.endDate);
}
export function isTradeablePick(
  pick: Pick<
    Doc<"draftPicks">,
    | "playerId"
    | "isSigning"
    | "onClockStartedAt"
    | "onClockExpiresAt"
    | "onClockEndedAt"
  >,
): boolean {
  return (
    !pick.playerId &&
    !pick.isSigning &&
    pick.onClockStartedAt == null &&
    pick.onClockExpiresAt == null &&
    pick.onClockEndedAt == null
  );
}

export function pendingTradeDrafts(seasons: Doc<"seasons">[], date: string) {
  const window = tradeDraftWindow(
    tradeCalendar(seasons),
    getTorontoDate(),
    Date.now(),
  );
  const ids = new Set([window.season?.id, window.following?.id]);
  return seasons.filter(
    (s) => ids.has(s._id) && (day(s.startDate) ?? "") > date,
  );
}
function bounded<T>(rows: T[], maximum: number, label: string): T[] {
  if (rows.length > maximum)
    throw Error(`${label} exceeds the supported trade scope`);
  return rows;
}
export function tradeFingerprint(request: TradeRequest) {
  return JSON.stringify({
    seasonId: request.seasonId,
    teamAId: request.teamAId,
    teamBId: request.teamBId,
    effectiveDate: request.effectiveDate,
    notes: request.notes.trim(),
    playerIdsA: [...request.playerIdsA].sort(),
    playerIdsB: [...request.playerIdsB].sort(),
    pickIdsA: [...request.pickIdsA].sort(),
    pickIdsB: [...request.pickIdsB].sort(),
  });
}
function signedDay(contract: Doc<"contracts">) {
  const value = contract.signingDate ?? contract.startDate;
  return tradeSigningDay(toUtcTimestamp(value));
}
export function playingTradeContract(contract: Doc<"contracts">, date: string) {
  const signed = signedDay(contract),
    expires = day(contract.expiryDate);
  return (
    transferableKind(contract) &&
    signed !== null &&
    signed <= date &&
    expires !== null &&
    expires >= date
  );
}
export function tradePickLabel(
  season: string,
  pick: Doc<"draftPicks">,
  names: Map<Id<"teams">, string | undefined>,
) {
  const original = pick.originalTeamId ?? pick.gshlTeamId;
  const franchise = original ? names.get(original) : null;
  return [
    season,
    franchise,
    "Round " + pick.round,
    Number(pick.pick) > 0 ? "Pick " + pick.pick : "Order pending",
  ]
    .filter(Boolean)
    .join(" / ");
}
export async function tradeSources(
  ctx: Ctx,
  seasonId: Id<"seasons">,
  teamAId: Id<"teams">,
  teamBId: Id<"teams">,
) {
  if (teamAId === teamBId) throw Error("Choose two different teams");
  const [season, teamA, teamB, rawSeasons] = await Promise.all([
    ctx.db.get(seasonId),
    ctx.db.get(teamAId),
    ctx.db.get(teamBId),
    ctx.db.query("seasons").take(201),
  ]);
  if (
    !season ||
    season.nhlOnly ||
    !season.isActive ||
    !teamA ||
    !teamB ||
    teamA.seasonId !== seasonId ||
    teamB.seasonId !== seasonId
  )
    throw Error("Choose two teams from the active GSHL season");
  const [franchiseA, franchiseB] = await Promise.all([
    ctx.db.get(teamA.franchiseId),
    ctx.db.get(teamB.franchiseId),
  ]);
  if (!franchiseA || !franchiseB || franchiseA.ownerId === franchiseB.ownerId)
    throw Error("Each trade team must have a different owner");
  const seasons = selectSeasonScope(bounded(rawSeasons, 200, "Seasons")).sort(
    (a, b) => Number(a.year) - Number(b.year),
  );
  const futureSeasons = seasons.filter(
    (s) => Number(s.year) >= Number(season.year),
  );
  const franchises = bounded(
    await ctx.db.query("franchises").take(501),
    500,
    "Franchises",
  );
  const ownerByFranchise = new Map(franchises.map((f) => [f._id, f.ownerId]));
  const seasonTeams = (
    await Promise.all(
      futureSeasons.map((s) =>
        ctx.db
          .query("teams")
          .withIndex("by_seasonId", (q) => q.eq("seasonId", s._id))
          .take(65),
      ),
    )
  ).flatMap((rows) => bounded(rows, 64, "Season teams"));
  const franchiseNames = new Map(franchises.map((f) => [f._id, f.name]));
  const originNameByTeam = new Map(
    seasonTeams.map((t) => [t._id, franchiseNames.get(t.franchiseId)]),
  );
  const teams = seasonTeams.filter((t) =>
    [franchiseA.ownerId, franchiseB.ownerId].includes(
      ownerByFranchise.get(t.franchiseId)!,
    ),
  );
  const contracts = (
    await Promise.all(
      [franchiseA.ownerId, franchiseB.ownerId].map((ownerId) =>
        ctx.db
          .query("contracts")
          .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
          .take(301),
      ),
    )
  ).flatMap((rows) => bounded(rows, 300, "Owner contracts"));
  const picks = (
    await Promise.all(
      teams.map((t) =>
        ctx.db
          .query("draftPicks")
          .withIndex("by_gshlTeamId", (q) => q.eq("gshlTeamId", t._id))
          .take(101),
      ),
    )
  ).flatMap((rows) => bounded(rows, 100, "Team picks"));
  return {
    season,
    teamA,
    teamB,
    franchiseA,
    franchiseB,
    seasons,
    futureSeasons,
    teams,
    contracts,
    picks,
    ownerByFranchise,
    originNameByTeam,
  };
}

/** All ownership, cap, and keeper-pick checks finish before the caller writes. */
export async function prepareTrade(
  ctx: Ctx,
  request: TradeRequest,
  // Commissioner records can describe transfers already reflected on a roster.
  // Owner offers must match both original franchises and the sending roster.
  offer?: {
    proposerFranchiseId: Id<"franchises">;
    recipientFranchiseId: Id<"franchises">;
  },
) {
  const ids = [...request.playerIdsA, ...request.playerIdsB];
  const pickIds = [...request.pickIdsA, ...request.pickIdsB];
  if (!ids.length && !pickIds.length)
    throw Error("Choose at least one player or draft pick");
  if (
    ids.length > 20 ||
    pickIds.length > 30 ||
    new Set(ids).size !== ids.length ||
    new Set(pickIds).size !== pickIds.length
  )
    throw Error("Trade assets must be unique and within the supported limit");
  if (request.notes.length > 1000)
    throw Error("Trade notes are limited to 1,000 characters");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(request.effectiveDate) ||
    day(request.effectiveDate) !== request.effectiveDate ||
    request.effectiveDate > getTorontoDate()
  )
    throw Error("Choose a valid trade date that is not in the future");
  const source = await tradeSources(
    ctx,
    request.seasonId,
    request.teamAId,
    request.teamBId,
  );
  if (
    request.effectiveDate < (day(source.season.startDate) ?? "9999") ||
    request.effectiveDate > (day(source.season.endDate) ?? "")
  )
    throw Error("The trade date must fall in the selected season");
  const {
    teamA,
    teamB,
    franchiseA,
    franchiseB,
    contracts,
    teams,
    seasons,
    futureSeasons,
    ownerByFranchise,
  } = source;
  if (
    offer &&
    (franchiseA._id !== offer.proposerFranchiseId ||
      franchiseB._id !== offer.recipientFranchiseId)
  ) {
    throw new Error("Team ownership changed. Request a new offer.");
  }
  const teamOwner = (team: Doc<"teams">) =>
    ownerByFranchise.get(team.franchiseId)!;
  const receivingTeam = (seasonId: Id<"seasons">, ownerId: Id<"owners">) => {
    const matches = teams.filter(
      (t) => t.seasonId === seasonId && teamOwner(t) === ownerId,
    );
    if (matches.length !== 1)
      throw Error(
        "Each future season must have exactly one team for the receiving owner",
      );
    return matches[0]!;
  };
  const playerDocs = await Promise.all(ids.map((id) => ctx.db.get(id)));
  const transferredPlayers: Array<{
    player: Doc<"players">;
    from: Doc<"teams">;
    to: Doc<"teams">;
    contracts: Doc<"contracts">[];
  }> = [];
  const contractOwners = new Map<Id<"contracts">, Id<"owners">>();
  const allContracts = new Map(contracts.map((c) => [c._id, c]));
  for (let index = 0; index < ids.length; index++) {
    const player = playerDocs[index];
    if (!player?.isActive)
      throw Error("A selected player is missing or inactive");
    const from = request.playerIdsA.includes(player._id) ? teamA : teamB;
    const to = from._id === teamA._id ? teamB : teamA;
    if (
      player.ownerId &&
      ![teamOwner(from), teamOwner(to)].includes(player.ownerId)
    )
      throw Error(`${player.fullName} belongs to a third team`);
    if (player.gshlTeamId && ![from._id, to._id].includes(player.gshlTeamId))
      throw Error(`${player.fullName} is assigned to a third team`);
    if (
      offer &&
      ((player.ownerId && player.ownerId !== teamOwner(from)) ||
        (player.gshlTeamId && player.gshlTeamId !== from._id))
    ) {
      throw new Error("A player no longer belongs to the sending team.");
    }
    const playerContracts = bounded(
      await ctx.db
        .query("contracts")
        .withIndex("by_playerId", (q) => q.eq("playerId", player._id))
        .take(51),
      50,
      "Player contracts",
    );
    for (const contract of playerContracts.filter(transferableKind)) {
      const expires = day(contract.expiryDate);
      if (!expires)
        throw Error(
          `${player.fullName}'s contract expiry must be resolved first`,
        );
      if (expires < request.effectiveDate) continue;
      const signed = signedDay(contract);
      if (!signed || signed > request.effectiveDate)
        throw Error(
          `${player.fullName} has a contract signed after the trade date; resolve the transaction order first`,
        );
    }
    const moving = playerContracts.filter((c) =>
      playingTradeContract(c, request.effectiveDate),
    );
    for (const contract of moving) {
      if (contract.ownerId !== teamOwner(from))
        throw Error(
          `${player.fullName}'s contract is not owned by the sending team`,
        );
      if (
        contract.contractSalary == null ||
        contract.contractSalary === "" ||
        !Number.isFinite(Number(contract.contractSalary)) ||
        Number(contract.contractSalary) < 0 ||
        !Number.isInteger(Number(contract.contractLength)) ||
        Number(contract.contractLength) < 1 ||
        Number(contract.contractLength) > 3
      )
        throw Error(
          `${player.fullName}'s contract salary and term must be resolved first`,
        );
      if (!day(contract.startDate) || !day(contract.expiryDate))
        throw Error(
          `${player.fullName}'s contract dates must be resolved first`,
        );
      allContracts.set(contract._id, contract);
      contractOwners.set(contract._id, teamOwner(to));
    }
    for (let i = 0; i < moving.length; i++)
      for (let j = i + 1; j < moving.length; j++) {
        const left = moving[i]!,
          right = moving[j]!;
        if (
          day(left.startDate)! <= day(right.expiryDate)! &&
          day(right.startDate)! <= day(left.expiryDate)!
        )
          throw Error(`${player.fullName} has overlapping contracts`);
      }
    if (!moving.length && !player.ownerId)
      throw Error(`${player.fullName} has no team or transferable contract`);
    transferredPlayers.push({ player, from, to, contracts: moving });
  }
  const pickById = new Map(source.picks.map((p) => [p._id, { ...p }]));
  const originalPicks = new Map(source.picks.map((p) => [p._id, p]));
  const seasonById = new Map(seasons.map((s) => [s._id, s]));
  const pendingDraft = (season: Doc<"seasons">) => {
    const date = day(season.startDate);
    const draft = toUtcTimestamp(season.draftStartAt);
    return Boolean(
      date &&
        date > request.effectiveDate &&
        (draft === null || draft > Date.now()),
    );
  };
  const pickTransfers: Array<{
    pickId: Id<"draftPicks">;
    label: string;
    fromTeamId: Id<"teams">;
    toTeamId: Id<"teams">;
  }> = [];
  const tradeDrafts = pendingTradeDrafts(futureSeasons, request.effectiveDate);
  for (const id of pickIds) {
    const pick = pickById.get(id);
    const from = request.pickIdsA.includes(id) ? teamA : teamB;
    const to = from._id === teamA._id ? teamB : teamA;
    const pickTeam = teams.find((t) => t._id === pick?.gshlTeamId);
    const season = pick && seasonById.get(pick.seasonId);
    if (!pick || !pickTeam || teamOwner(pickTeam) !== teamOwner(from))
      throw Error("A selected pick no longer belongs to the sending team");
    if (season && pendingDraft(season) && !tradeDrafts.includes(season))
      throw Error("Only picks in the next two drafts can be traded");
    if (!season || !pendingDraft(season) || !isTradeablePick(pick))
      throw Error(
        "Only unused, unreserved picks from drafts that have not started can be traded",
      );
    const destination = receivingTeam(pick.seasonId, teamOwner(to));
    pickTransfers.push({
      pickId: id,
      label: tradePickLabel(season.name, pick, source.originNameByTeam),
      fromTeamId: from._id,
      toTeamId: to._id,
    });
    pick.gshlTeamId = destination._id;
    pick.originalTeamId ??= pickTeam._id;
    pick.isTraded = true;
  }
  const reservations: Array<{
    playerId: Id<"players">;
    playerName: string;
    seasonName: string;
    teamName: string;
    pickLabel: string;
    pickId: Id<"draftPicks">;
  }> = [];
  for (const season of futureSeasons) {
    const start = day(season.startDate);
    if (!start) throw Error("Future season dates are required");
    if (start <= request.effectiveDate) continue;
    const covers = (contract: Doc<"contracts">) =>
      Boolean(
        day(contract.startDate) &&
          day(contract.startDate)! <= start &&
          day(contract.expiryDate) &&
          day(contract.expiryDate)! >= start,
      );
    const affected =
      transferredPlayers.some((move) => move.contracts.some(covers)) ||
      pickTransfers.some(
        (transfer) => pickById.get(transfer.pickId)?.seasonId === season._id,
      );
    if (!affected) continue;
    if (!pendingDraft(season))
      throw Error(
        `The ${season.name} draft has already started; keeper reservations are locked`,
      );
    const keepers = [...allContracts.values()].filter(
      (contract) =>
        transferableKind(contract) &&
        signedDay(contract) !== null &&
        signedDay(contract)! <= getTorontoDate() &&
        covers(contract),
    );
    const keeperIds = new Set(keepers.map((contract) => contract.playerId));
    // Repack both complete keeper classes, including players who were not traded.
    for (const pick of pickById.values()) {
      if (pick.seasonId !== season._id || !pick.isSigning) continue;
      if (!pick.playerId || !keeperIds.has(pick.playerId))
        throw Error("An existing keeper pick has no matching contract");
      if (
        pick.onClockStartedAt != null ||
        pick.onClockExpiresAt != null ||
        pick.onClockEndedAt != null
      )
        throw Error("A keeper reservation is locked by its draft");
      pick.playerId = null;
      pick.isSigning = false;
    }
    for (const ownerId of [franchiseA.ownerId, franchiseB.ownerId]) {
      const owned = keepers.filter(
        (contract) =>
          (contractOwners.get(contract._id) ?? contract.ownerId) === ownerId,
      );
      if (!owned.length) continue;
      const remaining = new Set(owned.map((contract) => contract.playerId));
      if (remaining.size !== owned.length)
        throw Error("A keeper has overlapping contracts");
      const destination = receivingTeam(season._id, ownerId);
      const available = [...pickById.values()]
        .filter(
          (p) =>
            p.seasonId === season._id &&
            p.gshlTeamId === destination._id &&
            isTradeablePick(p),
        )
        .sort(
          (a, b) =>
            Number(b.round) - Number(a.round) ||
            Number(b.pick) - Number(a.pick) ||
            b._id.localeCompare(a._id),
        )
        .slice(0, owned.length);
      if (available.length !== owned.length)
        throw Error(
          `No keeper pick is available for ${ownerId === franchiseA.ownerId ? franchiseA.name : franchiseB.name} in ${season.name}`,
        );
      // Retain existing assignments whenever their picks remain in the final class.
      for (const pick of available) {
        const previous = originalPicks.get(pick._id)?.playerId;
        if (previous && remaining.delete(previous)) pick.playerId = previous;
      }
      for (const pick of available) {
        const playerId = pick.playerId ?? [...remaining].sort()[0];
        if (!playerId)
          throw Error("The final keeper class could not be resolved");
        remaining.delete(playerId);
        const player = await ctx.db.get(playerId);
        if (!player) throw Error("A keeper player is missing");
        pick.playerId = playerId;
        pick.isSigning = true;
        reservations.push({
          playerId,
          playerName: player.fullName,
          seasonName: season.name,
          teamName:
            ownerId === franchiseA.ownerId ? franchiseA.name : franchiseB.name,
          pickId: pick._id,
          pickLabel: `Round ${pick.round}, pick ${pick.pick ?? "—"}`,
        });
      }
    }
  }
  const capCheckSeasons: Array<{
    year: number;
    name: string;
    startDate: string;
    endDate: string;
  }> = futureSeasons.map((season) => ({
    year: Number(season.year),
    name: season.name,
    startDate: day(season.startDate) ?? "",
    endDate: day(season.endDate) ?? "",
  }));
  const maxContractYear = Math.max(
    ...capCheckSeasons.map((s) => s.year),
    ...[...allContracts.values()]
      .map((c) =>
        Number((day(c.capHitEndDate ?? c.expiryDate) ?? "").slice(0, 4)),
      )
      .filter((y) => Number.isFinite(y) && y > 0),
  );
  for (
    let year = Number(source.season.year);
    year <= maxContractYear;
    year += 1
  ) {
    if (!capCheckSeasons.some((s) => s.year === year)) {
      capCheckSeasons.push({
        year,
        name: `${year - 1}-${String(year).slice(-2)}`,
        startDate: `${year - 1}-09-01`,
        endDate: `${year}-06-30`,
      });
    }
  }
  capCheckSeasons.sort((a, b) => a.year - b.year);

  const caps: Array<{
    teamName: string;
    seasonName: string;
    committed: number;
  }> = [];
  for (const owner of [franchiseA.ownerId, franchiseB.ownerId]) {
    for (const season of capCheckSeasons) {
      const start = season.startDate,
        end = season.endDate;
      if (!start || !end)
        throw Error("Season dates are required for cap checks");
      let committed = 0;
      for (const contract of allContracts.values()) {
        if ((contractOwners.get(contract._id) ?? contract.ownerId) !== owner)
          continue;
        const from = day(contract.startDate),
          through = day(contract.capHitEndDate ?? contract.expiryDate);
        if (through && through < start) continue;
        if (from && from > end) continue;
        if (!from || !through)
          throw Error("Contract dates are required for cap checks");
        const rawSalary = contract.capHit ?? contract.contractSalary;
        const salary = Number(rawSalary);
        if (
          rawSalary == null ||
          rawSalary === "" ||
          !Number.isFinite(salary) ||
          salary < 0
        )
          throw Error("Contract cap charges must be valid");
        committed += salary;
      }
      if (committed > SALARY_CAP)
        throw Error(
          `${owner === franchiseA.ownerId ? franchiseA.name : franchiseB.name} would exceed the salary cap in ${season.name}`,
        );
      caps.push({
        teamName:
          owner === franchiseA.ownerId ? franchiseA.name : franchiseB.name,
        seasonName: season.name,
        committed,
      });
    }
  }
  const pickChanges = [...pickById.values()].filter(
    (p) => JSON.stringify(p) !== JSON.stringify(originalPicks.get(p._id)),
  );
  const snapshot = JSON.stringify({
    request: tradeFingerprint(request),
    franchises: [franchiseA, franchiseB],
    players: playerDocs,
    contracts: [...allContracts.values()].sort((a, b) =>
      a._id.localeCompare(b._id),
    ),
    picks: source.picks,
    teams,
    seasons,
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(snapshot),
  );
  const version = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return {
    source,
    transferredPlayers,
    contractOwners,
    pickChanges,
    version,
    preview: {
      version,
      teamAName: franchiseA.name,
      teamBName: franchiseB.name,
      players: transferredPlayers.map((m) => ({
        playerId: m.player._id,
        playerName: m.player.fullName,
        fromTeamId: m.from._id,
        toTeamId: m.to._id,
        contractIds: m.contracts.map((c) => c._id),
        contracts: m.contracts.map((c) => ({
          salary: Number(c.contractSalary),
          expires: day(c.expiryDate),
          status: c.expiryStatus,
        })),
      })),
      picks: pickTransfers,
      reservations,
      caps,
    },
  };
}
