export type TeamJerseyVariant = "home" | "away";

export interface TeamJerseySource {
  abbr?: string | null;
  homeJerseyUrl?: string | null;
  awayJerseyUrl?: string | null;
}

const BUILTIN_JERSEY_ABBRS = new Set([
  "adas",
  "bb",
  "beh",
  "cum",
  "dfg",
  "flsh",
  "hub",
  "ij",
  "oxf",
  "pep",
  "poo",
  "rud",
  "sau",
  "twc",
]);

function normalizeJerseyUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns the default static `/jerseys/<abbr>-<variant>.svg` paths for active
 * GSHL franchises that ship with built-in jersey graphics.
 */
export function getDefaultTeamJerseyUrls(
  abbr: string | null | undefined,
): { homeJerseyUrl: string | null; awayJerseyUrl: string | null } {
  const normalized = abbr?.trim().toLowerCase() ?? "";
  if (!normalized || !BUILTIN_JERSEY_ABBRS.has(normalized)) {
    return { homeJerseyUrl: null, awayJerseyUrl: null };
  }
  return {
    homeJerseyUrl: `/jerseys/${normalized}-home.svg`,
    awayJerseyUrl: `/jerseys/${normalized}-away.svg`,
  };
}

/**
 * Resolves a team's home or away jersey URL, preferring an explicit stored URL
 * on the franchise/team record and falling back to the built-in `/jerseys/` SVG.
 */
export function resolveTeamJerseyUrl(
  team: TeamJerseySource | null | undefined,
  variant: TeamJerseyVariant,
): string | null {
  if (!team) return null;
  const explicit = normalizeJerseyUrl(
    variant === "home" ? team.homeJerseyUrl : team.awayJerseyUrl,
  );
  if (explicit) return explicit;
  const defaults = getDefaultTeamJerseyUrls(team.abbr);
  return variant === "home" ? defaults.homeJerseyUrl : defaults.awayJerseyUrl;
}
