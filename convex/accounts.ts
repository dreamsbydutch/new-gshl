import { selectSeasonScope } from "../src/lib/utils/domain/season-scope";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireCommissioner } from "./lib/auth";
import { toUtcTimestamp } from "./lib/timestamps";
import {
  balanceCents,
  checkedCents,
  delta,
  ensureOpening,
  loadFeeRows,
  ownerOrThrow,
  text,
} from "./lib/accountLedger";

const kind = v.union(
  v.literal("charge"),
  v.literal("payment"),
  v.literal("credit"),
  v.literal("refund"),
);

export const overview = query({
  args: {},
  handler: async (ctx) => {
    await requireCommissioner(ctx);
    const [owners, seasonRows] = await Promise.all([
      ctx.db.query("owners").take(1001),
      ctx.db.query("seasons").take(201),
    ]);
    const seasons = selectSeasonScope(seasonRows);
    if (owners.length > 1000 || seasonRows.length > 200)
      throw new Error(
        "Accounts overview exceeds its supported owner or season limit",
      );
    return {
      owners: owners.map((owner) => ({
        _id: owner._id,
        firstName: owner.firstName,
        lastName: owner.lastName,
        isActive: owner.isActive,
        balanceCents: balanceCents(owner),
      })),
      seasons: seasons.map((season) => ({
        _id: season._id,
        name: season.name,
      })),
    };
  },
});

export const history = query({
  args: { ownerId: v.id("owners"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    const owner = await ownerOrThrow(ctx, args.ownerId);
    if (args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 100)
      throw new Error("Page size must be between 1 and 100");
    const result = await ctx.db
      .query("ownerLedgerEntries")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", args.ownerId))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...result,
      openingBalanceCents:
        args.paginationOpts.cursor === null && result.page.length === 0
          ? balanceCents(owner)
          : null,
    };
  },
});

export const record = mutation({
  args: {
    ownerId: v.id("owners"),
    kind,
    amountCents: v.number(),
    effectiveAt: v.number(),
    description: v.string(),
    reference: v.optional(v.string()),
    requestId: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireCommissioner(ctx);
    const owner = await ownerOrThrow(ctx, args.ownerId);
    checkedCents(args.amountCents, true);
    if (
      !Number.isSafeInteger(args.effectiveAt) ||
      toUtcTimestamp(args.effectiveAt) === null
    )
      throw new Error("Invalid effective date");
    const description = text(args.description, "Description");
    const reference = args.reference?.trim()
      ? text(args.reference, "Reference", 200)
      : undefined;
    const requestId = text(args.requestId, "Request ID", 200);
    const existing = await ctx.db
      .query("ownerLedgerEntries")
      .withIndex("by_requestId", (q) => q.eq("requestId", requestId))
      .unique();
    if (existing) {
      if (
        existing.ownerId !== args.ownerId ||
        existing.kind !== args.kind ||
        existing.amountCents !== args.amountCents ||
        existing.effectiveAt !== args.effectiveAt ||
        existing.description !== description ||
        existing.reference !== reference
      )
        throw new Error("Request ID already used for a different entry");
      return existing._id;
    }
    const nextBalance = checkedCents(balanceCents(owner) + delta(args));
    const now = Date.now();
    await ensureOpening(ctx, owner, actor._id, now);
    const entryId = await ctx.db.insert("ownerLedgerEntries", {
      ...args,
      description,
      reference,
      requestId,
      createdAt: now,
      createdBy: actor._id,
    });
    await ctx.db.patch(owner._id, { owing: nextBalance / 100, updatedAt: now });
    return entryId;
  },
});

export const voidEntry = mutation({
  args: { entryId: v.id("ownerLedgerEntries"), reason: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireCommissioner(ctx);
    const reason = text(args.reason, "Void reason");
    const entry = await ctx.db.get(args.entryId);
    if (!entry) throw new Error("Entry not found");
    if (entry.kind === "opening")
      throw new Error("Use a manual adjustment to correct an opening balance");
    if (entry.voidedAt !== undefined) return;
    const owner = await ownerOrThrow(ctx, entry.ownerId);
    const nextBalance = checkedCents(balanceCents(owner) - delta(entry));
    const now = Date.now();
    await ctx.db.patch(entry._id, {
      voidedAt: now,
      voidedBy: actor._id,
      voidReason: reason,
    });
    await ctx.db.patch(owner._id, { owing: nextBalance / 100, updatedAt: now });
  },
});
export const feePreview = query({
  args: { seasonId: v.id("seasons"), amountCents: v.number() },
  handler: async (ctx, args) => {
    await requireCommissioner(ctx);
    return (await loadFeeRows(ctx, args.seasonId, args.amountCents)).rows;
  },
});
export const assessFees = mutation({
  args: { seasonId: v.id("seasons"), amountCents: v.number() },
  handler: async (ctx, args) => {
    const actor = await requireCommissioner(ctx);
    const { season, rows } = await loadFeeRows(
      ctx,
      args.seasonId,
      args.amountCents,
    );
    const now = Date.now();
    let created = 0;
    for (const row of rows) {
      if (row.assessed) continue;
      const owner = await ownerOrThrow(ctx, row.ownerId);
      const nextBalance = checkedCents(balanceCents(owner) + args.amountCents);
      await ensureOpening(ctx, owner, actor._id, now);
      await ctx.db.insert("ownerLedgerEntries", {
        ownerId: owner._id,
        kind: "charge",
        amountCents: args.amountCents,
        effectiveAt: now,
        description: `${season.name} annual league fee — ${row.teamName}`,
        seasonId: season._id,
        teamId: row.teamId,
        createdAt: now,
        createdBy: actor._id,
      });
      await ctx.db.patch(owner._id, {
        owing: nextBalance / 100,
        updatedAt: now,
      });
      created++;
    }
    return { created };
  },
});
