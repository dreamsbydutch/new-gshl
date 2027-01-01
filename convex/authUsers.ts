import { requireServerSecret } from "./lib/auth";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { applyAuthUserAccess, publicAuthUser } from "./lib/authUserOwnerLink";
import { appRoleValidator, userStatusValidator } from "./lib/validators";

export const upsertGoogleUser = mutation({
  args: {
    serverSecret: v.string(),
    googleSubject: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const now = Date.now();
    const normalizedEmail = args.email.trim().toLowerCase();
    const bySubject = await ctx.db
      .query("authUsers")
      .withIndex("by_googleSubject", (q) =>
        q.eq("googleSubject", args.googleSubject),
      )
      .unique();
    const byEmail = await ctx.db
      .query("authUsers")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();
    const existing = bySubject ?? byEmail;

    if (bySubject && byEmail && bySubject._id !== byEmail._id) {
      throw new Error("Google identity conflicts with an existing account");
    }

    // Google subjects never change. A new subject on a known address means the
    // mailbox changed hands, so it must not inherit that account's access.
    if (existing && existing.googleSubject !== args.googleSubject) {
      throw new Error("This email is linked to a different Google account");
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: normalizedEmail,
        name: args.name,
        image: args.image,
        updatedAt: now,
        lastLoginAt: now,
      });
      return publicAuthUser((await ctx.db.get(existing._id))!);
    }

    const id = await ctx.db.insert("authUsers", {
      googleSubject: args.googleSubject,
      email: normalizedEmail,
      name: args.name,
      image: args.image,
      role: "viewer",
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    });
    return publicAuthUser((await ctx.db.get(id))!);
  },
});

export const byGoogleSubject = query({
  args: { serverSecret: v.string(), googleSubject: v.string() },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const user = await ctx.db
      .query("authUsers")
      .withIndex("by_googleSubject", (q) =>
        q.eq("googleSubject", args.googleSubject),
      )
      .unique();
    return user ? publicAuthUser(user) : null;
  },
});

export const list = query({
  args: { serverSecret: v.string() },
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    return (await ctx.db.query("authUsers").collect()).map(publicAuthUser);
  },
});

export const updateAccess = mutation({
  args: {
    serverSecret: v.string(),
    id: v.id("authUsers"),
    role: appRoleValidator,
    status: userStatusValidator,
    ownerId: v.optional(v.id("owners")),
  },
  handler: async (ctx, { serverSecret, ...access }) => {
    requireServerSecret(serverSecret);
    return publicAuthUser(await applyAuthUserAccess(ctx, access));
  },
});
