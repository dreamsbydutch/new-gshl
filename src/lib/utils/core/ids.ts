type IdLike = string | number | boolean;
type JsonIdValue =
  | IdLike
  | null
  | JsonIdValue[]
  | { [key: string]: JsonIdValue };

/**
 * Normalizes id list.
 *
 * @param value - The source value to process.
 * @returns The normalized id list.
 */
export function normalizeIdList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => normalizeIdList(entry));
  }

  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean"
  ) {
    return [];
  }

  const raw = String(value).trim();
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as JsonIdValue;
    if (Array.isArray(parsed)) {
      return normalizeIdList(parsed);
    }
  } catch {
    // Fall through to CSV parsing.
  }

  return raw
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
}

export function normalizeTeamIds(teamIds: string[]) {
  return [...new Set(teamIds)].sort().join(",");
}

export function parseTeamIds(teamIdsKey: string) {
  return teamIdsKey ? teamIdsKey.split(",") : [];
}

/** Checks the shape of a stored id so a mistyped link can skip the lookup. */
export function isStoredId(value: string | null | undefined): value is string {
  return /^[a-z0-9]{31,37}$/.test(value ?? "");
}
