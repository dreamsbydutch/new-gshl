import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AppRole, UserStatus } from "../../src/lib/types/auth";

/** Owner identity is independent of current league participation. */
export async function validateAuthUserOwnerLink(
  ctx: Pick<MutationCtx, "db">,
  userId: Id<"authUsers">,
  role: AppRole,
  ownerId?: Id<"owners">,
): Promise<Id<"owners"> | undefined> {
  if (role === "viewer") return undefined;
  if (!ownerId) {
    if (role === "owner") {
      throw new Error("Owners must be linked to an owner record");
    }
    return undefined;
  }
  const owner = await ctx.db.get(ownerId);
  if (!owner) throw new Error("Owner link must reference an existing owner");

  const linked = await ctx.db
    .query("authUsers")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .take(2);
  if (linked.some((user) => user._id !== userId)) {
    throw new Error("That owner is already linked to another account");
  }
  return ownerId;
}

/** Save an account's role, status and owner link after checking the link. */
export async function applyAuthUserAccess(
  ctx: Pick<MutationCtx, "db">,
  access: {
    id: Id<"authUsers">;
    role: AppRole;
    status: UserStatus;
    ownerId?: Id<"owners">;
  },
) {
  const { id, role, status } = access;
  if (!(await ctx.db.get(id))) throw new Error("User not found");
  const ownerId = await validateAuthUserOwnerLink(
    ctx,
    id,
    role,
    access.ownerId,
  );
  await ctx.db.patch(id, { role, status, ownerId, updatedAt: Date.now() });
  return (await ctx.db.get(id))!;
}

/** An account as the web server reads it, with readable dates. */
export function publicAuthUser(user: Doc<"authUsers">) {
  return {
    ...user,
    id: user._id,
    createdAt: new Date(user.createdAt).toISOString(),
    updatedAt: new Date(user.updatedAt).toISOString(),
    lastLoginAt: new Date(user.lastLoginAt).toISOString(),
  };
}
