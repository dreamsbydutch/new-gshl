import { normalizeDateOnlyValue as coreNormalizeDateOnlyValue } from "../../../src/lib/utils/core/date";

/** Normalizes any date-like operator value into a YYYY-MM-DD key or null. */
export function normalizeDateOnlyValue(input: unknown): string | null {
  return coreNormalizeDateOnlyValue(
    input as Parameters<typeof coreNormalizeDateOnlyValue>[0],
  );
}

/** Normalizes a date-like value into a YYYY-MM-DD key, or empty string. */
export function toDateKey(value: unknown): string {
  return normalizeDateOnlyValue(value) ?? "";
}
