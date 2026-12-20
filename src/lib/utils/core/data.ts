type UtilityValue =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | Date
  | object
  | null
  | undefined;

/**
 * Checks whether defined.
 *
 * @param value - The source value to process.
 * @returns The resulting defined.
 */
export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Checks whether a value is a non-null, non-array plain object record.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Converts primitive values into a string, returning empty string otherwise.
 */
export function toStringValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

/**
 * Converts input into number.
 *
 * @param value - The source value to process.
 * @param fallback - The fallback to use.
 * @returns The converted number.
 */
export function toNumber(value: UtilityValue, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const num = typeof value === "string" ? parseFloat(value) : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Converts nullable numeric inputs into finite numbers or null.
 */
export function toNullableNumber(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = toNumber(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}
