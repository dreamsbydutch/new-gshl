/**
 * Consolidated GSHL ratings engine.
 *
 * Call `calculateRating({ kind, ...params })` as the unified intake for every
 * rating algorithm, or import individual pure scorers directly when streaming
 * batches or fitting references.
 */

export {
  calculateRating,
  POWER_PROFILE,
  powerGrade,
  projectTeamPower,
  type HockeyTalentRatingRequest,
  type KeeperSalaryRatingRequest,
  type NhlSeasonRatingRequest,
  type NhlSeasonRatingResult,
  type OwnerLadderRatingRequest,
  type PlayerCareerRatingRequest,
  type PlayerDayRatingRequest,
  type PlayerDayRatingResult,
  type PlayerOverallRatingRequest,
  type PlayerPeriodRatingRequest,
  type PlayerPeriodRatingResult,
  type PlayerWeekRatingRequest,
  type RatingKind,
  type RatingRequest,
  type RatingResultMap,
  type TeamDayRatingRequest,
  type TeamPowerRatingRequest,
  type TeamSeasonRatingRequest,
  type TeamWeekRatingRequest,
} from "./router";

export {
  keeperBoard,
  keeperVersion,
  keeperHorizonWeights,
  keeperValue,
  goalieValueShare,
  goalieRealizedShare,
  gamesAvailable,
  workload,
  positionMask,
  skaterStarts,
  forwardMarket,
  outcome,
  type KeeperLine,
  type KeeperSource,
} from "./keeper-salary";

export {
  overallBoard,
  overallSeasonWeights,
  presentSkaterValue,
  presentGoalieValue,
} from "./player-overall";

export { relaunchAnnualSalary } from "./relaunch-salary-curve";

export {
  createDayMarket,
  fitDayGrade,
  prepareDayGrades,
  validateDay,
  goalieWinWeight,
  type DayPools,
  type HistoricalDay,
  type PlayedDay,
  type Position,
} from "./player-day";

export {
  fitPositions,
  gradePosition,
  periodGrade,
  periodScorer,
  scoringShare,
  type Benchmark,
  type Curve,
  type Observation,
  type Period,
  type Role,
  type Stats,
} from "./player-period";

export {
  marketForYear,
  nhlSeasonRating,
  nhlSeasonValue,
  periodValue,
  seasonAnchor,
} from "./fantasy-market";

export {
  adjustForSpotStarts,
  contexts,
  efficiencyBlend,
  evaluate,
  fit,
  goalieImpact,
  goalieKeys,
  goalieRules,
  nhlSeasonGames,
  nhlSeasonWeeks,
  policy,
  rating,
  replacementMarket,
  skaterImpact,
  skaterKeys,
  value,
  type Game,
  type Impact,
  type Line,
  type Side,
} from "./nhl-fantasy-impact";

export {
  calculateTeamPeriodImpact,
  type TeamPeriodInput,
  type TeamPeriodScope,
} from "./team-period";

export {
  AVERAGE_HOCKEY_RATING,
  HOCKEY_RATINGS_REFRESH_SECONDS,
  HOCKEY_RATINGS_URL,
  OPEN_ROSTER_SPOT_RATING,
  formatHockeyRating,
  formatTeamHockeyRating,
  hockeyRatingsSchema,
  parseHockeyTalentRatings,
} from "./hockey-talent";
