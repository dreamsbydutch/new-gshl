import { canManageOwnTeam } from "../../src/lib/utils/domain/auth";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type AuthCtx = QueryCtx | MutationCtx;
type CurrentUser = NonNullable<Awaited<ReturnType<AuthCtx["db"]["get"]>>>;

export async function requireActiveUser(ctx: AuthCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");

  const user = await ctx.db.get(identity.subject as Id<"authUsers">);
  if (user?.status !== "active") throw new Error("Unauthenticated");
  return user;
}

export async function requireOwnerOrCommissioner(ctx: AuthCtx) {
  const user = await requireActiveUser(ctx);
  if (!canManageOwnTeam(user.role)) {
    throw new Error("Forbidden");
  }
  return user;
}

export async function requireCommissioner(ctx: AuthCtx) {
  const user = await requireActiveUser(ctx);
  if (user.role !== "commissioner") throw new Error("Forbidden");
  return user;
}

export async function requireOwnerAccess(ctx: AuthCtx, ownerId: Id<"owners">) {
  const user = await requireOwnerOrCommissioner(ctx);
  if (user.role !== "commissioner" && user.ownerId !== ownerId) {
    throw new Error("Forbidden");
  }
  return user;
}

export type { CurrentUser };

/** Returns true when a configured server secret matches the provided token. */
export function hasValidServerSecret(serverSecret?: string): boolean {
  const expected = process.env.CONVEX_SERVER_SECRET;
  return Boolean(expected && serverSecret && serverSecret === expected);
}

/** Authorizes trusted server and operator requests. */
export function requireServerSecret(
  serverSecret: string,
  message = "Unauthorized server request",
) {
  if (!hasValidServerSecret(serverSecret)) {
    throw new Error(message);
  }
}

/** Market actions always belong to the signed-in owner, including commissioners. */
export async function activeMarketOwner(ctx: AuthCtx) {
  const user = await requireActiveUser(ctx);
  const ownerId = user.ownerId;
  if (!ownerId || !canManageOwnTeam(user.role)) return null;
  const franchise = await activeOwnerFranchise(ctx, ownerId);
  return franchise ? { ...user, ownerId, franchise } : null;
}

export async function activeOwnerFranchise(
  ctx: AuthCtx,
  ownerId: Id<"owners">,
) {
  const owner = await ctx.db.get(ownerId);
  if (!owner?.isActive) return null;
  const franchises = await ctx.db
    .query("franchises")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .collect();
  return franchises.find((f) => f.isActive) ?? null;
}

export async function requireMarketOwner(ctx: AuthCtx) {
  const user = await activeMarketOwner(ctx);
  if (!user) throw new Error("Forbidden: an active team owner is required.");
  return user;
}
