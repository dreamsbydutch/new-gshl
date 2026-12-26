import type {
  Contract,
  Player,
  PlayerSplitStatLine,
  SeasonCaptainCandidate,
  SeasonCaptainRole,
} from "@gshl-types";
import type { PlayerTransaction } from "@gshl-lib/types/player-history";
import { normalizeDateOnlyValue } from "../core/date";
import {
  ContractStatus,
  PositionGroup,
  SeasonType,
} from "../domain/constants";
import { isPlayingContract } from "../domain/contracts";
import { openingSigningSalary } from "./signing-value";
import letters from "@gshl-lib/config/nhl-letters.json";

function normalize(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function isCaptainContract(
  deal: Pick<Contract, "contractType"> & {
    expiryStatus?: Contract["expiryStatus"] | null;
  },
) {
  return isPlayingContract({
    contractType: deal.contractType,
    expiryStatus: deal.expiryStatus ?? ContractStatus.RFA,
  });
}

function finiteOr(value: number | null | undefined, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// Carry forward substantial stints only. A year away resets the streak.
export function nextCaptainTenure(
  rows: readonly Pick<
    PlayerSplitStatLine,
    "playerId" | "days" | "lastRosterDate"
  >[],
  previous: ReadonlyMap<string, number>,
) {
  const totals = new Map<string, number>();
  let latest = "";
  for (const row of rows) {
    totals.set(
      row.playerId,
      (totals.get(row.playerId) ?? 0) + (Number(row.days) || 0),
    );
    if (row.lastRosterDate && row.lastRosterDate > latest)
      latest = row.lastRosterDate;
  }
  const longest = Math.max(0, ...totals.values());
  const next = new Map<string, number>();
  for (const row of rows) {
    const days = totals.get(row.playerId) ?? 0;
    if (
      days > 0 &&
      (days === longest ||
        (days >= longest / 2 && latest && row.lastRosterDate === latest))
    ) {
      next.set(
        row.playerId,
        Math.min(2, (previous.get(row.playerId) ?? 0) + 1),
      );
    }
  }
  return next;
}

// Use opening-day terms so a later extension cannot change past selections.
export function captainBonuses(
  prior: ReadonlyMap<string, number>,
  contracts: readonly (Pick<
    Contract,
    | "playerId"
    | "ownerId"
    | "startDate"
    | "signingDate"
    | "expiryDate"
    | "contractLength"
    | "contractType"
  > & { expiryStatus?: Contract["expiryStatus"] | null })[],
  ownerId: string,
  openingDay: string,
) {
  const bonus = new Map(prior);
  const opening = normalizeDateOnlyValue(openingDay) ?? openingDay;
  for (const deal of contracts) {
    const start = normalizeDateOnlyValue(deal.startDate);
    const signed = normalizeDateOnlyValue(deal.signingDate);
    const expiry = normalizeDateOnlyValue(deal.expiryDate);
    if (
      deal.ownerId !== ownerId ||
      !start ||
      !signed ||
      !expiry ||
      start > opening ||
      signed > opening ||
      expiry < opening ||
      !isCaptainContract(deal)
    )
      continue;
    const term = Number(deal.contractLength);
    if (term !== 2 && term !== 3) continue;
    const id = deal.playerId;
    bonus.set(
      id,
      Math.max(bonus.get(id) ?? 0, (prior.get(id) ?? 0) + term - 1),
    );
  }
  return Object.fromEntries(bonus);
}

// Signing slots are bookkeeping, not draft choices. Use the larger signal
// if both a real pick and a playing contract exist for the same skater.
export function captainInvestment(
  teamId: string,
  ownerId: string,
  openingDay: string,
  draft: readonly {
    gshlTeamId: string;
    playerId?: string | null;
    round: string | number;
    isSigning: boolean;
  }[],
  contracts: readonly (Pick<
    Contract,
    | "id"
    | "ownerId"
    | "playerId"
    | "startDate"
    | "expiryDate"
    | "signingDate"
    | "contractSalary"
    | "contractType"
  > & { expiryStatus?: Contract["expiryStatus"] | null })[],
) {
  const points: Record<string, number> = {};
  const rounds = [12, 10, 8, 6, 5, 4, 3, 2, 1];
  for (const pick of draft) {
    if (pick.gshlTeamId !== teamId || !pick.playerId || pick.isSigning)
      continue;
    const value = rounds[Number(pick.round) - 1] ?? 0;
    if (value)
      points[pick.playerId] = Math.max(points[pick.playerId] ?? 0, value);
  }
  const deals = contracts
    .filter((row) => row.ownerId === ownerId && isCaptainContract(row))
    .map((row) => ({
      id: row.id,
      ownerId: row.ownerId,
      playerId: row.playerId,
      start: row.startDate,
      end: row.expiryDate,
      signed: row.signingDate,
      salary: Number(row.contractSalary),
    }));
  for (const id of new Set(deals.map((row) => row.playerId))) {
    const salary = openingSigningSalary(deals, id, ownerId, openingDay);
    if (salary)
      points[id] = Math.max(points[id] ?? 0, Math.min(12, salary / 1_000_000));
  }
  return points;
}

// Give the opening roster first priority. A missing prior
// rating is kept distinct from a player who joined later.
export function openingTalent(
  teamId: string,
  opening: readonly { gshlTeamId: string; playerId: string }[],
  draft: readonly { gshlTeamId: string; playerId?: string | null }[],
  previous: ReadonlyMap<string, number>,
) {
  const starters = opening.filter((row) => row.gshlTeamId === teamId);
  const roster = starters.length
    ? starters
    : draft.filter((row) => row.gshlTeamId === teamId);
  const talent: Record<string, number | null> = {};
  for (const { playerId } of roster)
    if (playerId) talent[playerId] = previous.get(playerId) ?? null;
  return talent;
}

// NHL official roster reports, first 30 regular-season games per league year.
// A letter is evidence of leadership, not a prerequisite for selection.
export function captainCandidates(
  rows: readonly PlayerSplitStatLine[],
  players: readonly Pick<Player, "id" | "fullName">[],
  year: number,
  talent: Readonly<Record<string, number | null>>,
  bonuses: Readonly<Record<string, number>> = {},
  replacements: Readonly<Record<string, number>> = {},
  context: {
    previousCaptainId?: string;
    investment?: Readonly<Record<string, number>>;
  } = {},
): SeasonCaptainCandidate[] {
  const roles: Record<string, { C: string[]; A: string[] }> = letters;
  const captains = new Set(roles[year]?.C.map(normalize));
  const alternates = new Set(roles[year]?.A.map(normalize));
  const totals = new Map<
    string,
    { days: number; last: string; adds: number }
  >();
  let latest = "",
    maxDays = 0;
  for (const row of rows) {
    if (row.posGroup !== PositionGroup.F && row.posGroup !== PositionGroup.D)
      continue;
    const entry = totals.get(row.playerId) ?? {
      days: 0,
      last: "",
      adds: 0,
    };
    entry.days += Number(row.days) || 0;
    if (row.seasonType === SeasonType.REGULAR_SEASON)
      entry.adds += Number(row.ADD) || 0;
    if (row.lastRosterDate && row.lastRosterDate > entry.last)
      entry.last = row.lastRosterDate;
    latest = entry.last > latest ? entry.last : latest;
    maxDays = Math.max(maxDays, entry.days);
    totals.set(row.playerId, entry);
  }

  const seen = new Set<string>();
  return players
    .flatMap(({ id, fullName }): SeasonCaptainCandidate[] => {
      if (seen.has(id)) return [];
      seen.add(id);
      const stats = totals.get(id);
      const starter = talent[id] !== undefined;
      // A few older splits lack end dates. Accept those only with full tenure.
      if (
        !stats ||
        !maxDays ||
        (!starter && stats.days < maxDays / 2) ||
        (stats.last && stats.last !== latest) ||
        (!stats.last && stats.days < maxDays)
      )
        return [];
      const name = normalize(fullName);
      const role: SeasonCaptainRole | undefined = captains.has(name)
        ? "C"
        : alternates.has(name)
          ? "A"
          : undefined;
      // Freeze the ranking before play. Current splits only establish
      // availability, so an injury or a hot streak cannot change the order.
      const incumbent = starter && id === context.previousCaptainId;
      const baseTalent = finiteOr(starter ? talent[id] : replacements[id], 65);
      const score =
        baseTalent +
        (role === "C" ? 9 : role === "A" ? 5 : 0) +
        Math.min(4, finiteOr(bonuses[id], 0)) +
        finiteOr(context.investment?.[id], 0) +
        (incumbent ? 8 : 0);
      return [
        {
          id,
          fullName,
          role,
          starter,
          incumbent,
          score,
          last: stats.last,
          adds: stats.adds,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.starter) - Number(a.starter) ||
        Math.round(b.score * 100) - Math.round(a.score * 100) ||
        Number(b.incumbent) - Number(a.incumbent) ||
        a.fullName.localeCompare(b.fullName) ||
        a.id.localeCompare(b.id),
    );
}

export function eligibleCaptain(
  teamId: string,
  moves: readonly PlayerTransaction[],
  candidate: { adds: number; last: string },
) {
  const teamMoves = moves.filter((move) =>
    move.teams?.some((team) => team.id === teamId),
  );
  if (teamMoves.some((move) => move.kind === "drop")) return false;
  // Trade records list both clubs. Require roster evidence after the trade.
  if (
    teamMoves.some(
      (move) =>
        move.kind === "trade" &&
        Boolean(move.date) &&
        (!candidate.last || move.date >= candidate.last),
    )
  )
    return false;
  // One add can mark a midseason arrival. Repeated adds suggest a broken stint.
  return candidate.adds <= 1;
}
