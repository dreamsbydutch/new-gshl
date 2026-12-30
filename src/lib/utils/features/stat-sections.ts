// Use the same current scoring groups even when displaying older seasons.
// Labels and keys vary between the NHL, Yahoo and GSHL tables.
const sections = {
  rating: [
    "Rating",
    "seasonRating",
    "overallRating",
    "Power",
    "performanceImpact",
    "powerRating",
    "formRating",
    "talentRating",
  ],
  usage: [
    "days",
    "Roster days",
    "GP",
    "GS",
    "gamesPlayed",
    "gamesStarted",
    "playersUsed",
  ],
  skater: ["G", "A", "P", "PPP", "SOG", "HIT", "BLK"],
  goalie: ["W", "GA", "GAA", "SV", "SA", "SVP", "SV%"],
  legacy: ["PM", "+/-", "+/−", "PIM", "PPG"],
  saves: ["SO", "QS", "RBS"],
  time: ["TOI", "TOI/G"],
  management: ["MS", "BS", "ADD", "Adds"],
  availability: ["MG", "IR", "IRplus", "IR+"],
  game: ["today", "Score"],
  record: ["teamW", "teamL", "teamT", "teamHW", "teamHL"],
  conference: ["teamCCW", "teamCCHW", "teamCCHL", "teamCCL", "teamCCT"],
  power: [
    "powerElo",
    "powerEloPre",
    "powerEloPost",
    "powerEloDelta",
    "powerEloExpected",
    "powerEloK",
  ],
  model: [
    "powerStatScore",
    "powerStatEwma",
    "powerTalent",
    "powerGmScore",
    "powerHistoryPrior",
    "powerComposite",
  ],
  rank: ["powerRk", "overallRk", "conferenceRk", "wildcardRk"],
  awards: ["hart", "norris", "vezina", "calder", "jackAdams", "GMOY"].flatMap(
    (award) => [award + "Rating", award + "Rk"],
  ),
};

const byKey = new Map(
  Object.entries(sections).flatMap(([section, keys]) =>
    keys.map((key) => [key.toUpperCase(), section] as const),
  ),
);

const goalieOrder = new Map(
  sections.goalie.map((k, index) => [k.toUpperCase(), index] as const),
);

export function statGroup(key: string) {
  return byKey.get(key.toUpperCase());
}

// Keep labels and actions in place. Sort only display columns, retaining the
// original order inside each section (and canonical W GA GAA SV SA SV% order
// for goalie stats) and a trailing rating when present.
export function groupStats<T>(
  columns: readonly T[],
  key: (column: T) => string,
) {
  const result: T[] = [];
  const groups = new Map<string, T[]>();
  function flush() {
    for (const group of Object.keys(sections)) {
      const members = groups.get(group);
      if (!members) continue;
      if (group === "goalie") {
        members.sort(
          (a, b) =>
            (goalieOrder.get(key(a).toUpperCase()) ?? 99) -
            (goalieOrder.get(key(b).toUpperCase()) ?? 99),
        );
      }
      result.push(...members);
    }
    groups.clear();
  }
  columns.forEach((column, index) => {
    const group = statGroup(key(column));
    if (
      !group ||
      group === "game" ||
      (group === "rating" && index === columns.length - 1)
    ) {
      flush();
      result.push(column);
    } else {
      const members = groups.get(group) ?? [];
      members.push(column);
      groups.set(group, members);
    }
  });
  flush();
  return result;
}
