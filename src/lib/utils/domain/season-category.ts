const SEASON_CATEGORIES = new Set([
  "G",
  "A",
  "P",
  "PM",
  "PIM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
  "TOI",
]);

// Keys omit spaces, underscores and hyphens. seasonCategoryKey strips them.
const SEASON_CATEGORY_ALIASES = new Map<string, string>([
  ["GOALS", "G"],
  ["ASSISTS", "A"],
  ["POINTS", "P"],
  ["+/", "PM"],
  ["PLUSMINUS", "PM"],
  ["PLUS/MINUS", "PM"],
  ["PENALTYMINUTES", "PIM"],
  ["POWERPLAYPOINTS", "PPP"],
  ["SHOTS", "SOG"],
  ["SHOTSONGOAL", "SOG"],
  ["HITS", "HIT"],
  ["BLOCKS", "BLK"],
  ["BLOCKEDSHOTS", "BLK"],
  ["WINS", "W"],
  ["GOALSAGAINST", "GA"],
  ["GOALSAGAINSTAVERAGE", "GAA"],
  ["SV%", "SVP"],
  ["SAVE%", "SVP"],
  ["SAVEPERCENTAGE", "SVP"],
  ["SAVES", "SV"],
  ["SHUTOUTS", "SO"],
]);

/** Canonical stat key, or null for a name that is not a category. */
export function findSeasonCategoryKey(category: string): string | null {
  const key = category
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  const resolved = SEASON_CATEGORY_ALIASES.get(key) ?? key;
  return SEASON_CATEGORIES.has(resolved) ? resolved : null;
}

/** Canonical stat key. Unknown names throw so scoring never drops a category. */
export function seasonCategoryKey(category: string): string {
  const key = findSeasonCategoryKey(category);
  if (!key) throw Error(`Unknown season category: ${JSON.stringify(category)}`);
  return key;
}
