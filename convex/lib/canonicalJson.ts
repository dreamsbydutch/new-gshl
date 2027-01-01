/**
 * Deterministic JSON serialization with sorted object keys for optimistic
 * precondition comparisons and content hashing.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}:${canonicalJson(entryValue)}`,
      );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Deep structural equality based on canonical key-sorted JSON. */
export function canonicalEqual(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

/** One comparable string for a set of rows, whatever order they were read in. */
export function rowsFingerprint(
  rows: readonly Record<string, unknown>[],
): string {
  return canonicalJson(
    [...rows].sort((a, b) => String(a._id).localeCompare(String(b._id))),
  );
}
