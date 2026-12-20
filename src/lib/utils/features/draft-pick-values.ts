export {
  buildPickValues,
  capPointsPerMillion,
  playingPoints,
  signingTerms,
} from "../../../../scripts/src/runtime/draft-pick-values";
import { signingTerms } from "../../../../scripts/src/runtime/draft-pick-values";
import type { Contract, Player } from "@gshl-types";
import { transferableContractKind } from "../domain/contracts";

export function draftAvailability(
  startDate: string,
  players: readonly (Pick<Player, "id" | "age" | "overallRating" | "ownerId"> &
    Partial<Pick<Player, "isResignable" | "isSignable">>)[],
  contracts: readonly Contract[],
  nearerDraft?: string,
) {
  const rights = contracts.filter(
    (c) => transferableContractKind(c) && c.signingStatus !== "Buyout",
  );
  const held = new Set(
    rights
      .filter((c) => c.startDate <= startDate && c.expiryDate >= startDate)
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
