import { canonicalEqual } from "./canonicalJson";

const withoutUpdateTimestamp = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter(([key]) => key !== "updatedAt"),
      )
    : value;

export const equal = (a: unknown, b: unknown) =>
  canonicalEqual(withoutUpdateTimestamp(a), withoutUpdateTimestamp(b));
