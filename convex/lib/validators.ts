import { v } from "convex/values";

export const nullableString = v.union(v.string(), v.null());
export const nullableNumber = v.union(v.number(), v.null());
export const nhlPosGroupValidator = v.union(
  v.literal("F"),
  v.literal("D"),
  v.literal("G"),
);
export const orderByValidator = v.record(
  v.string(),
  v.union(v.literal("asc"), v.literal("desc")),
);
export const listQueryArgs = {
  where: v.optional(v.record(v.string(), v.any())),
  orderBy: v.optional(orderByValidator),
};
