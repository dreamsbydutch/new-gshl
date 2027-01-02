import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { scheduleAfter, scheduledFunctionsEnabled } from "./scheduling";
import { unresolvedUfaOfferGroups } from "./ufaReconciliation";
import { calculateOddsEntries } from "./ufaResolution";

type Group = Doc<"ufaOfferGroups">;
type Offer = Doc<"ufaOffers">;
type OddsEntry = { offerId: string; probability: number };

const isOpen = (group: Group) => group.status === "open";

const pendingIn = (group: Group, offers: readonly Offer[]) =>
  offers.filter(
    (offer) => offer.groupId === group._id && offer.status === "pending",
  );

const calculate = (
  ctx: Pick<QueryCtx, "db">,
  groups: readonly Group[],
  offers: readonly Offer[],
) =>
  calculateOddsEntries(ctx, [...groups], [...offers]) as Promise<
    [string, OddsEntry[]][]
  >;

/**
 * Each open group's odds as saved on its bids. Only a group holding a bid
 * without saved odds is worked out on the spot.
 */
export async function readOddsByGroup(
  ctx: Pick<QueryCtx, "db">,
  groups: readonly Group[],
  offers: readonly Offer[],
): Promise<Record<string, OddsEntry[]>> {
  const result: Record<string, OddsEntry[]> = {};
  const unsaved: Group[] = [];
  for (const group of groups.filter(isOpen)) {
    const entries: OddsEntry[] = [];
    const pending = pendingIn(group, offers);
    for (const { _id, odds } of pending)
      if (odds !== undefined) entries.push({ offerId: _id, probability: odds });
    result[group._id] = entries;
    if (entries.length < pending.length) unsaved.push(group);
  }
  if (unsaved.length)
    for (const [groupId, entries] of await calculate(ctx, unsaved, offers))
      result[groupId] = entries;
  return result;
}

/** Recalculate open groups and save the odds on each bid they changed for. */
export async function storeBidOdds(ctx: MutationCtx, groups: readonly Group[]) {
  const open = groups.filter(isOpen);
  if (!open.length) return 0;
  const offers = (
    await Promise.all(
      open.map((group) =>
        ctx.db
          .query("ufaOffers")
          .withIndex("by_group", (q) => q.eq("groupId", group._id))
          .collect(),
      ),
    )
  ).flat();
  const next = new Map(
    (await calculate(ctx, open, offers)).flatMap(([, entries]) =>
      entries.map((entry) => [entry.offerId, entry.probability] as const),
    ),
  );
  let changed = 0;
  for (const offer of offers) {
    const odds = next.get(offer._id);
    if (odds === undefined || odds === offer.odds) continue;
    await ctx.db.patch(offer._id, { odds });
    changed += 1;
  }
  return changed;
}

/**
 * Refresh open bids right after a change that moves their odds, such as a
 * signing, a trade or a new owner ladder. Does nothing when no bids are open.
 */
export async function queueOddsRefresh(ctx: MutationCtx) {
  if (!scheduledFunctionsEnabled()) return;
  if (!(await unresolvedUfaOfferGroups(ctx)).some(isOpen)) return;
  await scheduleAfter(ctx, 0, internal.ufa.refreshOdds, {});
}
