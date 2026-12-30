import type {
  PerformanceFilters,
  PerformanceColumnGroup,
  PerformanceKind,
  PerformanceRow,
} from "../../types/performances";
import { weeklyForm, weeklyTalent } from "../domain/team-week-power";
import {
  gshlPerformanceRating,
  performanceImpact,
  type GshlRatingPeriod,
  type RatingSeason,
} from "../domain/gshl-performance-rating";
import {
  hasNhlGoalieExposure,
  nhlSeasonMinGames,
} from "../domain/nhl-season-qualification";

export const PERFORMANCE_KINDS: { value: PerformanceKind; label: string }[] = [
  { value: "playerDay", label: "Player days" },
  { value: "playerWeek", label: "Player weeks" },
  { value: "playerSplit", label: "Player splits" },
  { value: "playerTotal", label: "Player totals" },
  { value: "playerNhl", label: "Player NHL stats" },
  { value: "teamDay", label: "Team days" },
  { value: "teamWeek", label: "Team weeks" },
  { value: "teamSeason", label: "Team seasons" },
  { value: "playerCareer", label: "Player careers" },
  { value: "teamCareer", label: "Franchise careers" },
];
const hockeyStats = [
  "GP",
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
];
const commonStats = [
  "Rating",
  ...hockeyStats,
  "days",
  "MG",
  "IR",
  "IRplus",
  "GS",
  "ADD",
  "MS",
  "BS",
];
const goalieStats = new Set([
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
  "QS",
  "RBS",
]);
export function performanceStats(kind: PerformanceKind): string[] {
  if (kind === "playerCareer") return hockeyStats;
  if (kind === "teamCareer")
    return [
      ...hockeyStats.filter((stat) => stat !== "GAA" && stat !== "SVP"),
      "teamW",
      "teamL",
      "teamT",
    ];
  if (kind === "playerNhl")
    return [
      "seasonRating",
      "overallRating",
      ...hockeyStats,
      "QS",
      "RBS",
      "age",
      "salary",
    ];
  if (kind === "teamWeek")
    return [
      ...commonStats,
      "powerRating",
      "formRating",
      "talentRating",
      "powerRk",
    ];
  if (kind === "teamSeason")
    return [
      ...commonStats,
      "teamW",
      "teamHW",
      "teamHL",
      "teamL",
      "teamT",
      "teamCCW",
      "teamCCHW",
      "teamCCHL",
      "teamCCL",
      "teamCCT",
      "playersUsed",
      "powerRk",
      "overallRk",
      "conferenceRk",
      "wildcardRk",
      "hartRating",
      "hartRk",
      "norrisRating",
      "norrisRk",
      "vezinaRating",
      "vezinaRk",
      "calderRating",
      "calderRk",
      "jackAdamsRating",
      "jackAdamsRk",
      "GMOYRating",
      "GMOYRk",
    ];
  return commonStats;
}
export function performanceDirection(stat: string): "asc" | "desc" {
  return stat === "GA" ||
    stat === "GAA" ||
    stat === "RBS" ||
    stat.endsWith("Rk")
    ? "asc"
    : "desc";
}

export function performanceColumns(
  kind: PerformanceKind,
  group: PerformanceColumnGroup,
  sortStat: string,
): string[] {
  const stats = performanceStats(kind);
  const activity = [
    "ADD",
    "MS",
    "BS",
    "GP",
    "GS",
    "MG",
    "IR",
    "IRplus",
    "days",
    "playersUsed",
  ];
  const visible =
    group === "activity"
      ? activity.filter((stat) => stats.includes(stat))
      : group === "hockey"
        ? stats.filter(
            (stat) =>
              hockeyStats.includes(stat) || stat === "QS" || stat === "RBS",
          )
        : group === "ratings"
          ? stats.filter((stat) => /rating|power|Rk|gmLadder|GMOY/i.test(stat))
          : kind.startsWith("team")
            ? [...activity.filter((stat) => stats.includes(stat)), ...stats]
            : stats;
  return [
    ...new Set([...(stats.includes(sortStat) ? [sortStat] : []), ...visible]),
  ];
}
export function performanceNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  // Legacy time-on-ice values are stored as minutes:seconds.
  if (typeof value === "string" && /^\d+:\d{2}$/.test(value)) {
    const [minutes, seconds] = value.split(":").map(Number);
    return minutes! + seconds! / 60;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const periods: Record<
  Exclude<PerformanceKind, "playerNhl" | "playerCareer" | "teamCareer">,
  GshlRatingPeriod
> = {
  playerDay: "playerDayStatLines",
  playerWeek: "playerWeekStatLines",
  playerSplit: "playerSplitStatLines",
  playerTotal: "playerTotalStatLines",
  teamDay: "teamDayStatLines",
  teamWeek: "teamWeekStatLines",
  teamSeason: "teamSeasonStatLines",
};

export function performanceDisplayStats(
  kind: PerformanceKind,
  row: Record<string, unknown>,
  season?: number | RatingSeason,
): Record<string, number | null> {
  const stats = Object.fromEntries(
    performanceStats(kind).map((stat) => [stat, performanceNumber(row[stat])]),
  );
  // Career records aggregate native season totals; period ratings cannot be
  // summed into a career rating, so those record projections omit ratings.
  if (
    kind !== "playerNhl" &&
    kind !== "playerCareer" &&
    kind !== "teamCareer"
  ) {
    stats.performanceRating = gshlPerformanceRating(
      row,
      periods[kind],
      season,
    );
    stats.Rating = stats.performanceRating;
    if (kind === "teamWeek") {
      stats.formRating = weeklyForm(row);
      stats.talentRating = weeklyTalent(row);
    }
    // Keep the signed unit as hidden ordering metadata when percentile rounding ties.
    stats.performanceImpact = performanceImpact(row, periods[kind]);
  }
  return stats;
}
export function qualifiesForPerformance(
  row: Record<string, unknown>,
  filters: Omit<PerformanceFilters, "seasonIds">,
  seasonYear?: number,
): boolean {
  if (filters.seasonType && row.seasonType !== filters.seasonType) return false;
  if (filters.kind.startsWith("player")) {
    const goalie = row.posGroup === "G";
    if (filters.position === "goalie" && !goalie) return false;
    if (filters.position === "skater" && goalie) return false;
    if (goalieStats.has(filters.stat) && !goalie) return false;
  }
  const nhlRating =
    filters.kind === "playerNhl" && filters.stat === "seasonRating";
  if (nhlRating && !hasNhlGoalieExposure(row)) return false;
  // Availability stats can be meaningful on a day without a game played.
  const availabilityStat = [
    "days",
    "MG",
    "IR",
    "IRplus",
    "ADD",
    "MS",
    "BS",
  ].includes(filters.stat);
  const minimumGames =
    filters.minimumGames ??
    (nhlRating ? nhlSeasonMinGames(row.posGroup, { year: seasonYear }) : 1);
  if (
    filters.kind === "teamWeek" &&
    (filters.stat === "formRating" || filters.stat === "talentRating")
  )
    return (
      (performanceNumber(row.GP) ?? 0) >= minimumGames &&
      (filters.stat === "formRating" ? weeklyForm(row) : weeklyTalent(row)) !==
        null
    );
  // Empty/non-playing rows must not win rate-stat or shutout leaderboards.
  return (
    (availabilityStat || (performanceNumber(row.GP) ?? 0) >= minimumGames) &&
    (filters.stat === "Rating" &&
    (filters.kind === "teamWeek" ||
      filters.kind === "teamSeason" ||
      filters.kind === "teamDay")
      ? gshlPerformanceRating(row, periods[filters.kind], seasonYear) !== null
      : filters.kind === "teamWeek" && filters.stat === "performanceImpact"
        ? performanceImpact(row, "teamWeekStatLines") !== null
        : performanceNumber(row[filters.stat]) !== null)
  );
}
export function topPerformances(
  rows: readonly PerformanceRow[],
  stat: string,
  direction: "asc" | "desc",
): PerformanceRow[] {
  return [...rows]
    .filter((row) => row.stats[stat] != null)
    .sort((a, b) => {
      const difference =
        (a.stats[stat]! - b.stats[stat]!) * (direction === "asc" ? 1 : -1);
      const impactDifference =
        stat === "Rating" &&
        a.stats.performanceImpact != null &&
        b.stats.performanceImpact != null
          ? (a.stats.performanceImpact - b.stats.performanceImpact) *
            (direction === "asc" ? 1 : -1)
          : 0;
      return (
        difference ||
        impactDifference ||
        a.id.localeCompare(b.id) * (direction === "asc" ? 1 : -1)
      );
    })
    .slice(0, 100);
}
