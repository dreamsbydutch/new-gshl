import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** A member's saved choice for one alert, or null when they kept the default. */
export const notificationPreference = (
  ctx: Pick<QueryCtx, "db">,
  userId: Id<"authUsers">,
  category: Doc<"notificationPreferences">["category"],
) =>
  ctx.db
    .query("notificationPreferences")
    .withIndex("by_user_category", (q) =>
      q.eq("userId", userId).eq("category", category),
    )
    .unique();
