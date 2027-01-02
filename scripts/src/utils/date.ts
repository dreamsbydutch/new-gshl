import { normalizeDateOnlyValue as coreNormalizeDateOnlyValue } from "../../../src/lib/utils/core/date";
import { toText } from "./data";

/** Normalizes any date-like operator value into a YYYY-MM-DD key or null. */
export function normalizeDateOnlyValue(input: unknown): string | null {
  return coreNormalizeDateOnlyValue(
    input as Parameters<typeof coreNormalizeDateOnlyValue>[0],
  );
}

/** The YYYY-MM-DD a source timestamp starts with, or "" without one. */
export function dateOnly(value: unknown): string {
  return /^(\d{4}-\d{2}-\d{2})/.exec(toText(value))?.[1] ?? "";
}

/** True only for a real calendar day written as YYYY-MM-DD. */
export function isDayKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

/** UTC calendar day for a stored date, or "" when it is missing or invalid. */
export function formatDateOnly(value: unknown): string {
  if (!value && value !== 0) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  if (
    !(
      value instanceof Date ||
      typeof value === "string" ||
      typeof value === "number"
    )
  ) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}
