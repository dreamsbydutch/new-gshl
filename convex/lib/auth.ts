import { canManageOwnTeam } from "../../src/lib/utils/domain/auth";
import { matchesSecret } from "../../src/lib/utils/core/secret";
import type { Id } from "../_generated/dataModel";
import type { AuthCtx, CurrentUser } from "./types/auth";

/** The signed-in account, or null for visitors and disabled accounts. */
export async function optionalActiveUser(ctx: AuthCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const user = await ctx.db.get(identity.subject as Id<"authUsers">);
  return user?.status === "active" ? user : null;
}

/** The signed-in viewer's owner, or null when they are not linked to one. */
export async function optionalViewerOwnerId(ctx: AuthCtx) {
  return (await optionalActiveUser(ctx))?.ownerId ?? null;
}

export async function requireActiveUser(ctx: AuthCtx) {
  const user = await optionalActiveUser(ctx);
  if (!user) throw new Error("Unauthenticated");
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
  return matchesSecret(serverSecret, process.env.CONVEX_SERVER_SECRET);
}

/** Authorizes the browser worker, which holds its own narrower secret. */
export function requireWorkerSecret(workerSecret: string) {
  if (!matchesSecret(workerSecret, process.env.BROWSER_WORKER_SECRET))
    throw new Error("Unauthorized worker request");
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
