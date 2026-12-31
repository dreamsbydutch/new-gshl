/**
 * Main Hooks
 * ----------
 * Stable data, mutation, navigation, and integration hooks.
 *
 * Responsibilities:
 * - Query the remote data layer
 * - Provide simple filtering/selection options
 * - Return raw or lightly-adapted data structures
 * - Normalize loading and error states
 *
 * All hooks follow the options object pattern for consistent, flexible configuration.
 */

// Main data hooks
export { useAuthUserAdmin, useUpdateAuthUserAccess } from "./useAuthUsers";
export {
  useAuthActions,
  useAuthSession,
  useConvexAuth,
} from "./useAuthSession";
export { useJobAdmin } from "./useJobs";
export { useImageUpload } from "./useImageUpload";
export { useLeagueActivity } from "./useLeagueActivity";
export { useMockDraftPreview } from "./useDraftHub";
export { useOwnerRankings } from "./useOwnerRankings";
export {
  useUfaCatalog,
  useUfaOfferMutation,
  useUfaPublicState,
} from "./useUfa";
export { useConferenceContestView } from "./useConferenceContest";
export { usePowerRankingsPreview } from "./usePowerRankings";
export {
  useLatestWeeklyEdition,
  useWeeklyEdition,
  useWeeklyEditionArchive,
  useWeeklyEditionNewsroom,
} from "./useWeeklyEditions";
export {
  useContracts,
  useContractPlayerNhlSalaries,
  useCreateContract,
} from "./useContract";
export type {
  BuyoutContractType,
  CapSpaceEntry,
  ContractFilters,
  ContractSortOption,
  ContractSummary,
  FranchiseContractHistoryRowType,
  FranchiseDraftPickGroupType,
  FranchiseDraftPickRowType,
  UseContractDataOptions,
  UseContractDataResult,
  UseContractsOptions,
} from "@gshl-types";

// Draft pick hooks
export {
  useDraftTemplate,
  useDraftPicks,
  useDraftPickPages,
} from "./useDraftPick";
export {
  useDraftHubStatus,
  useDraftHubState,
  useSubmitDraftPick,
  useUndoDraftPick,
} from "./useDraftHub";
export { useAwards } from "./useAward";
export { usePlayerAwards, useAwardPlayers } from "./usePlayerAward";
export { useTeamAwards } from "./useTeamAward";
export type {
  UseAwardsOptions,
  UseDraftHubStatusOptions,
  UseDraftPicksOptions,
  UsePlayerAwardsOptions,
  UseTeamAwardsOptions,
} from "@gshl-types";

// Matchup and game hooks
export { useMatchupDetails } from "./useMatchupDetails";
export { useMatchups } from "./useMatchups";
export type { UseMatchupsOptions } from "@gshl-types";

// Standings detail hooks
export {
  useStandingsPowerHistory,
  useStandingsTeamDetail,
} from "./useStandings";
export type { UseStandingsTeamDetailOptions } from "@gshl-types";

// Team history hooks
export { useTeamHistorySummary } from "./useTeamHistory";
export type { UseTeamHistorySummaryOptions } from "@gshl-types";
export {
  useTradeBlockMarket,
  useTradePartnerAssets,
} from "./useTradeBlock";
export { useIncomingTradeCount, useProposeTrade, useTradeProposals } from "./useTradeProposals";
export { useWaivers } from "./useWaivers";

// Player hooks
export {
  usePlayers,
  usePlayerPages,
  usePlayersByIds,
  useActivePlayers,
  useRosterPlayers,
} from "./usePlayer";
export type {
  PlayerRankField,
  UsePlayersOptions,
  UseRosterPlayersOptions,
} from "@gshl-types";
export {
  usePlayerStats,
  useCareerSplits,
  usePlayerSplitsByTeams,
  usePlayerTotalsByPlayers,
  usePlayerNhlStatsByPlayers,
  useLatestPlayerNhlStats,
} from "./usePlayerStats";
export type { UsePlayerStatsOptions, UsePlayerStatsResult } from "@gshl-types";

// Season management hooks
export { useSeasons, useSeasonState } from "./useSeason";
export type { UseSeasonStateOptions, UseSeasonsOptions } from "@gshl-types";

// Domain-specific team, franchise, NHL and statistics reads
export {
  useTeams,
  useNHLTeams,
  useFranchises,
  useTeamDayStats,
  useTeamWeekStats,
  useTeamSeasonStats,
} from "./useTeam";
export type {
  EnrichedFranchise,
  UseNHLTeamsOptions,
  UseFranchisesOptions,
  UseTeamDayStatsOptions,
  UseTeamWeekStatsOptions,
  UseTeamSeasonStatsOptions,
  UseTeamsOptions,
} from "@gshl-types";

// Week and scheduling hooks
export { useWeeks } from "./useWeek";
export { useTeamScheduleSummary } from "./useTeamSchedule";
export { useWeeklyScheduleSummary } from "./useWeeklySchedule";
export type { UseWeeksOptions, WeekTimeMode } from "@gshl-types";

// Navigation selection hooks
export { useNav, useNavigationHydration } from "./useNav";
export {
  useAppPathname,
  useAppRouter,
  useAppSearchParams,
} from "./useNextNavigation";
