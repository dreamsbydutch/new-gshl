export {
  buildPickValues,
  draftedStarValue,
  capPointsPerMillion,
  playingPoints,
  signingTerms,
} from "../../../../scripts/src/runtime/draft-pick-values";
import {
  buildPickValues,
  signingTerms,
  eliteSigningProbability,
  eliteReturnGrade,
} from "../../../../scripts/src/runtime/draft-pick-values";
import type { DraftContract, Player } from "@gshl-types";
import { hasDraftRights, contractCoversDraft } from "../domain/contracts";

function mandatoryReturns(startDate: string, contracts: readonly DraftContract[]) {
  const rights = contracts.filter(hasDraftRights);
  const previousDraft =
    String(Number(startDate.slice(0, 4)) - 1) + startDate.slice(4);
  const mandatory = new Set(
    rights
      .filter(
        (c) =>
          c.expiryStatus === "UFA" &&
          c.expiryDate >= previousDraft &&
          c.expiryDate < startDate,
      )
      .map((c) => c.playerId),
  );
  for (const c of rights)
    if (contractCoversDraft(c, Date.parse(startDate)))
      mandatory.delete(c.playerId);
  return mandatory;
}

// An issued signing slot remains reserved in the official inventory. For
// forecasts, an expired second contract cannot withhold its player from the pool.
export function forecastSigningSlots<
  T extends { isSigning: boolean; playerId?: string | null },
>(picks: readonly T[], startDate: string, contracts: readonly DraftContract[]) {
  const mandatory = mandatoryReturns(startDate, contracts);
  return picks.map((p) =>
    p.isSigning && p.playerId && mandatory.has(p.playerId)
      ? { ...p, playerId: null }
      : p,
  );
}

export function eliteDraftReturns(
  draft: string | undefined,
  players: readonly { id: string; overallRating?: number | null }[],
  contracts: readonly DraftContract[],
) {
  if (!draft) return new Set<string>();
  const forced = mandatoryReturns(draft, contracts);
  return new Set(
    players
      .filter(
        (p) =>
          forced.has(p.id) &&
          Number.isFinite(p.overallRating) &&
          p.overallRating! >= eliteReturnGrade,
      )
      .map((p) => p.id),
  );
}

export function draftAvailability(
  startDate: string,
  players: readonly (Pick<Player, "id" | "age" | "overallRating" | "ownerId"> &
    Partial<Pick<Player, "isResignable" | "isSignable">>)[],
  contracts: readonly DraftContract[],
  nearerDraft?: string,
) {
  const rights = contracts.filter(hasDraftRights);
  const held = new Set(
    rights
      .filter((c) => contractCoversDraft(c, Date.parse(startDate)))
      .map((c) => c.playerId),
  );
  function expiries(
    draft: string,
    previous = String(Number(draft.slice(0, 4)) - 1) + draft.slice(4),
  ) {
    return new Map(
      rights
        .filter((c) => c.expiryDate < draft && c.expiryDate >= previous)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
        .map((c) => [c.playerId, c.expiryStatus]),
    );
  }
  const expiring = expiries(startDate, nearerDraft);
  const nearExpiring = nearerDraft ? expiries(nearerDraft) : undefined;
  const eliteReturns = eliteDraftReturns(nearerDraft, players, contracts);
  return new Map(
    players.map((p) => {
      if (held.has(p.id)) return [p.id, 0];
      const grade = p.overallRating;
      if (typeof grade !== "number" || !Number.isFinite(grade))
        return [p.id, 1];
      const status = expiring.get(p.id);
      if (status === "UFA") return [p.id, 1];
      const drafted = signingTerms(grade, p.age);
      const rfa = signingTerms(grade, p.age, true);
      if (status === "RFA") return [p.id, rfa[0]!];
      if (eliteReturns.has(p.id)) return [p.id, 1 - eliteSigningProbability];
      const priorStatus = nearExpiring?.get(p.id);
      const isRfa =
        priorStatus === "RFA" || (!priorStatus && p.isResignable === "RFA");
      const canSign = priorStatus
        ? priorStatus === "RFA"
        : p.ownerId && p.isSignable && (p.isResignable === "DRAFT" || isRfa);
      const terms = canSign ? (isRfa ? rfa : drafted) : [1, 0, 0, 0];
      if (!nearerDraft) return [p.id, terms[0]!];
      // A nearer-draft entrant can be retained by the team that selects him.
      // A one-year extension forces a return; a one-year first deal permits an RFA renewal.
      return [
        p.id,
        terms[0]! * drafted[0]! + terms[1]! * (isRfa ? 1 : rfa[0]!),
      ];
    }),
  );
}

export function forecastDraftValues(
  picks: Parameters<typeof buildPickValues>[0],
  players: Parameters<typeof draftAvailability>[1],
  contracts: readonly DraftContract[],
  startDate: string,
  nearerDraft?: string,
  pending = true,
) {
  const eliteRights = eliteDraftReturns(startDate, players, contracts);
  const chart = buildPickValues(
    pending ? forecastSigningSlots(picks, startDate, contracts) : picks,
    players,
    players,
    draftAvailability(startDate, players, contracts, nearerDraft),
    nearerDraft ? 2 : 1,
    eliteRights,
  );
  return { chart, eliteRights };
}

/** Compare like-sized inventories. Recorded selections break a run of tradeable picks. */
export function draftClassStrength(chart: ReturnType<typeof buildPickValues>) {
  if (!chart[0]?.adjusted) return null;
  let points = 0,
    reference = 0,
    drop = 0,
    after: string | null = null;
  for (const [i, row] of chart.entries()) {
    points += row.points;
    reference += row.historicalPoints;
    const next = chart[i + 1];
    if (
      next &&
      row.keeperProbability != null &&
      next.keeperProbability != null &&
      row.points - next.points > drop
    ) {
      drop = row.points - next.points;
      after = row.pick;
    }
  }
  return { index: Math.round((100 * points) / reference), drop, after };
}
