const SEASON_CATEGORY_ALIASES = new Map<string, string>([
  ["+/-", "PM"],
  ["PLUSMINUS", "PM"],
  ["PLUS_MINUS", "PM"],
  ["PLUS-MINUS", "PM"],
  ["PENALTYMINUTES", "PIM"],
  ["PENALTY_MINUTES", "PIM"],
  ["PENALTY-MINUTES", "PIM"],
  ["POWERPLAYPOINTS", "PPP"],
  ["POWER_PLAY_POINTS", "PPP"],
  ["POWER-PLAY-POINTS", "PPP"],
  ["SHOTS", "SOG"],
  ["SHOTSONGOAL", "SOG"],
  ["SHOTS_ON_GOAL", "SOG"],
  ["SHOTS-ON-GOAL", "SOG"],
  ["HITS", "HIT"],
  ["BLOCKS", "BLK"],
  ["WINS", "W"],
  ["GOALSAGAINST", "GA"],
  ["GOALS_AGAINST", "GA"],
  ["GOALS-AGAINST", "GA"],
  ["SV%", "SVP"],
  ["SAVEPERCENTAGE", "SVP"],
  ["SAVE_PERCENTAGE", "SVP"],
  ["SAVE-PERCENTAGE", "SVP"],
  ["SAVES", "SV"],
  ["SHUTOUTS", "SO"],
]);

export function seasonCategoryKey(category: string): string {
  const key = category.trim().toUpperCase();
  return SEASON_CATEGORY_ALIASES.get(key) ?? key;
}
