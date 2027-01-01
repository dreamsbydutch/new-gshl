/** Every stored rating version and the periods it may describe. Readers,
 * operator adapters and Convex writes share these exact checks. */

export const RATING_PERIODS = [
  "playerDayStatLines",
  "playerWeekStatLines",
  "playerSplitStatLines",
  "playerTotalStatLines",
  "playerCareerSplitStatLines",
  "playerCareerTotalStatLines",
  "teamDayStatLines",
  "teamWeekStatLines",
  "teamSeasonStatLines",
] as const;
export type GshlRatingPeriod = (typeof RATING_PERIODS)[number];

export function isGshlRatingPeriod(table: string): table is GshlRatingPeriod {
  return (RATING_PERIODS as readonly string[]).includes(table);
}

/** The losers' tournament is scored as part of the playoffs. */
export function isPlayoffSeasonType(seasonType: unknown): boolean {
  return seasonType === "PO" || seasonType === "LT";
}

// Bump whenever a change to display semantics requires refreshed leaderboard columns.
export const RATING_PROJECTION_REVISION = 2;

// Displayed grades.
export const GSHL_PERFORMANCE_RATING_VERSION = "gshl-performance-rating-100-v1";
export const TEAM_DAY_PERCENTILE_VERSION = "gshl-team-day-percentile-v1";
export const PLAYER_DAY_GRADE_V2 = "gshl-day-v2";
export const PLAYER_DAY_GRADE_VERSION = "gshl-day-v3";
// Stored days keep their label until they are graded again. Retro marks
// seasons whose reference includes later years.
const playerDayGrades: ReadonlySet<unknown> = new Set([
  PLAYER_DAY_GRADE_VERSION,
  "gshl-day-v3-retro",
  PLAYER_DAY_GRADE_V2,
  "gshl-day-v1",
  "gshl-day-v1-retro",
]);
export function isPlayerDayGradeVersion(version: unknown): version is string {
  return playerDayGrades.has(version);
}
export const PLAYER_PERIOD_GRADE_VERSION = "gshl-position-v1";
export const GOALIE_WEEK_GRADE_VERSION = "gshl-goalie-week-v2";

// Signed contributions.
export const LEGACY_IMPACT_VERSION = "gshl-category-impact-v3";
export const MARKET_RATING_VERSION = "gshl-category-impact-v3-market-v1";
// Player days and weeks score a goalie's own starts in place of his team's and
// skip the season-long concentration discount.
export const MARKET_APPEARANCE_VERSION = "gshl-category-impact-v3-market-v2";
// Season lines halve the excess shots and blocks discount. Careers can
// include older published seasons in the same expected-win units.
export const PLAYER_SEASON_MARKET_VERSION = "gshl-category-impact-v3-market-v3";
/** The market version new contributions carry for a period. */
export function marketVersion(period: string) {
  if (
    period === "playerSplitStatLines" ||
    period === "playerTotalStatLines" ||
    period === "playerCareerSplitStatLines" ||
    period === "playerCareerTotalStatLines"
  )
    return PLAYER_SEASON_MARKET_VERSION;
  return period === "playerDayStatLines" || period === "playerWeekStatLines"
    ? MARKET_APPEARANCE_VERSION
    : MARKET_RATING_VERSION;
}
// Playoff player totals and splits sum weekly blocks. The units still match
// market-v1, so careers can add both, but the grades need their own anchor.
export const PLAYOFF_RATING_VERSION =
  "gshl-category-impact-v3-market-playoff-v1";
export const TEAM_DAY_FORMATS = [2015, 2016, 2017, 2021, 2025] as const;
export type TeamDayFormat = (typeof TEAM_DAY_FORMATS)[number];
export function teamRatingFormat(year: number): TeamDayFormat {
  return TEAM_DAY_FORMATS.reduce<TeamDayFormat>(
    (format, start) => (year >= start ? start : format),
    TEAM_DAY_FORMATS[0],
  );
}
export type TeamDayImpactVersion =
  `gshl-category-impact-v3-team-day-v${1 | 2 | 3}-${TeamDayFormat}`;
export type MarketImpactVersion =
  | typeof PLAYER_SEASON_MARKET_VERSION
  | typeof MARKET_RATING_VERSION
  | typeof MARKET_APPEARANCE_VERSION
  | typeof PLAYOFF_RATING_VERSION;
export type ContributionVersion =
  | typeof LEGACY_IMPACT_VERSION
  | MarketImpactVersion
  | TeamDayImpactVersion;

export function teamDayImpactName(
  revision: 1 | 2 | 3,
  format: TeamDayFormat,
): TeamDayImpactVersion {
  return `gshl-category-impact-v3-team-day-v${revision}-${format}`;
}
const teamDayVersions: ReadonlySet<unknown> = new Set(
  ([1, 2, 3] as const).flatMap((revision) =>
    TEAM_DAY_FORMATS.map((format) => teamDayImpactName(revision, format)),
  ),
);

export function isTeamDayImpactVersion(
  version: unknown,
): version is TeamDayImpactVersion {
  return teamDayVersions.has(version);
}

export function isMarketImpactVersion(
  version: unknown,
): version is MarketImpactVersion {
  return (
    version === MARKET_RATING_VERSION ||
    version === PLAYER_SEASON_MARKET_VERSION ||
    version === MARKET_APPEARANCE_VERSION ||
    version === PLAYOFF_RATING_VERSION
  );
}

export function isContributionVersion(
  version: unknown,
): version is ContributionVersion {
  return (
    version === LEGACY_IMPACT_VERSION ||
    isMarketImpactVersion(version) ||
    isTeamDayImpactVersion(version)
  );
}

/** Whether a registered contribution or display version can describe a period. */
export function supportsRatingPeriod(
  version: unknown,
  period: GshlRatingPeriod,
): boolean {
  if (version === PLAYOFF_RATING_VERSION)
    return (
      period === "playerSplitStatLines" || period === "playerTotalStatLines"
    );
  if (
    version === TEAM_DAY_PERCENTILE_VERSION ||
    isTeamDayImpactVersion(version)
  )
    return period === "teamDayStatLines";
  if (
    version === MARKET_APPEARANCE_VERSION ||
    version === PLAYER_SEASON_MARKET_VERSION
  )
    return marketVersion(period) === version;
  if (isPlayerDayGradeVersion(version)) return period === "playerDayStatLines";
  if (version === GOALIE_WEEK_GRADE_VERSION) return period === "playerWeekStatLines";
  if (version === PLAYER_PERIOD_GRADE_VERSION)
    return period.startsWith("player") && period !== "playerDayStatLines";
  return (
    version === GSHL_PERFORMANCE_RATING_VERSION ||
    version === LEGACY_IMPACT_VERSION ||
    version === MARKET_RATING_VERSION
  );
}

/** Only unversioned rows hold the old display scores. An unknown version is
 * versioned, so it stays ungraded instead of passing for one of those. */
export function isVersionedRating(version: unknown): boolean {
  return version !== undefined && version !== null && version !== "";
}

/** False for unversioned rows. Throws for a version that is not registered. */
export function requireContributionVersion(
  version: unknown,
): version is ContributionVersion {
  if (!isVersionedRating(version)) return false;
  if (!isContributionVersion(version))
    throw Error(`Unsupported rating version: ${JSON.stringify(version)}`);
  return true;
}

/** Reject a write whose versions are unknown or belong to another period. */
export function requireRatingVersions(
  table: string,
  row: { ratingVersion?: unknown; performanceRatingVersion?: unknown },
): void {
  if (!isGshlRatingPeriod(table)) return;
  const { ratingVersion, performanceRatingVersion: grade } = row;
  if (
    requireContributionVersion(ratingVersion) &&
    !supportsRatingPeriod(ratingVersion, table)
  )
    throw Error(`Unsupported rating version for ${table}: ${ratingVersion}`);
  if (!isVersionedRating(grade)) return;
  // Generic grades carry the version of the contribution they convert.
  if (
    (!isPlayerDayGradeVersion(grade) &&
      grade !== PLAYER_PERIOD_GRADE_VERSION &&
      grade !== GOALIE_WEEK_GRADE_VERSION &&
      !isContributionVersion(grade)) ||
    !supportsRatingPeriod(grade, table)
  )
    throw Error(
      `Unsupported grade version for ${table}: ${JSON.stringify(grade)}`,
    );
}

// Player Overall on profiles. See scripts/src/runtime/player-overall.ts.
export const PLAYER_OVERALL_VERSION = "nhl-player-overall-v1";

// NHL season models. Research artifacts keep their own versions.
export const NHL_SEASON_VALUE_V1 = "nhl-season-value-v1";
export const NHL_SEASON_VALUE_VERSION = "nhl-season-value-v3";
export const NHL_HOCKEY_OVERALL_VERSION = "nhl-hockey-overall-reviewed-v1";
