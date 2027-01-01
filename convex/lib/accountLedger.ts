import type { Doc, Id } from "../_generated/dataModel";
import type { Kind } from "./types/accountLedger";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// Well below integer precision limits, including the legacy dollars conversion.
const MAX_CENTS = 100_000_000_00;

export function checkedCents(value: number, positive = false) {
  if (
    !Number.isSafeInteger(value) ||
    Math.abs(value) > MAX_CENTS ||
    (positive && value <= 0)
  )
    throw new Error("Amount must be valid whole cents within $100,000,000");
  return value;
}

export function balanceCents(owner: Doc<"owners">) {
  const cents = Math.round(owner.owing * 100);
  if (
    !Number.isFinite(owner.owing) ||
    Math.abs(owner.owing * 100 - cents) > 0.00001
  )
    throw new Error("Owner balance has invalid currency precision");
  return checkedCents(cents);
}

export function text(value: string, label: string, max = 500) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max)
    throw new Error(
      `${label} is required and must be at most ${max} characters`,
    );
  return trimmed;
}

export function delta(entry: { kind: Kind | "opening"; amountCents: number }) {
  return entry.kind === "payment" || entry.kind === "credit"
    ? -entry.amountCents
    : entry.amountCents;
}

export async function ownerOrThrow(
  ctx: QueryCtx | MutationCtx,
  ownerId: Id<"owners">,
) {
  const owner = await ctx.db.get(ownerId);
  if (!owner) throw new Error("Owner not found");
  return owner;
}

export async function ensureOpening(
  ctx: MutationCtx,
  owner: Doc<"owners">,
  actor: Id<"authUsers">,
  now: number,
) {
  const existing = await ctx.db
    .query("ownerLedgerEntries")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", owner._id))
    .first();
  if (!existing)
    await ctx.db.insert("ownerLedgerEntries", {
      ownerId: owner._id,
      kind: "opening",
      amountCents: balanceCents(owner),
      description: "Opening balance carried forward from existing owner owing",
      effectiveAt: now,
      createdAt: now,
      createdBy: actor,
    });
}

export async function loadFeeRows(
  ctx: QueryCtx | MutationCtx,
  seasonId: Id<"seasons">,
  amountCents: number,
) {
  checkedCents(amountCents, true);
  const season = await ctx.db.get(seasonId);
  if (!season) throw new Error("Season not found");
  const teams = await ctx.db
    .query("teams")
    .withIndex("by_seasonId", (q) => q.eq("seasonId", seasonId))
    .take(101);
  if (teams.length > 100)
    throw new Error("Season exceeds the supported limit of 100 teams");
  const rows = await Promise.all(
    teams.map(async (team) => {
      const franchise = await ctx.db.get(team.franchiseId);
      if (!franchise)
        throw new Error(
          "A season team has no franchise; correct it before assessing fees",
        );
      const owner = await ownerOrThrow(ctx, franchise.ownerId);
      const assessment = await ctx.db
        .query("ownerLedgerEntries")
        .withIndex("by_seasonId_teamId", (q) =>
          q.eq("seasonId", seasonId).eq("teamId", team._id),
        )
        .unique();
      return {
        teamId: team._id,
        ownerId: owner._id,
        ownerName: `${owner.firstName} ${owner.lastName}`,
        teamName: franchise.name,
        amountCents,
        assessed: assessment !== null,
      };
    }),
  );
  return { season, rows };
}
