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

/** Canonical stat key. Unknown names throw so scoring never drops a category. */
export function seasonCategoryKey(category: string): string {
  const key = category
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  const resolved = SEASON_CATEGORY_ALIASES.get(key) ?? key;
  if (!SEASON_CATEGORIES.has(resolved))
    throw Error(`Unknown season category: ${JSON.stringify(category)}`);
  return resolved;
}
