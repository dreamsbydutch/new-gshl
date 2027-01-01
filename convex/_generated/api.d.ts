/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as authUsers from "../authUsers.js";
import type * as awardCalculations from "../awardCalculations.js";
import type * as conferenceContest from "../conferenceContest.js";
import type * as crons from "../crons.js";
import type * as data from "../data.js";
import type * as draft from "../draft.js";
import type * as externalWorker from "../externalWorker.js";
import type * as frontend from "../frontend.js";
import type * as gshlImpactRatings from "../gshlImpactRatings.js";
import type * as health from "../health.js";
import type * as historicalNhlMetadata from "../historicalNhlMetadata.js";
import type * as http from "../http.js";
import type * as jobCatalog from "../jobCatalog.js";
import type * as jobRunner from "../jobRunner.js";
import type * as jobs from "../jobs.js";
import type * as lib_activeRoster from "../lib/activeRoster.js";
import type * as lib_activityDays from "../lib/activityDays.js";
import type * as lib_appHealth from "../lib/appHealth.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_authUserOwnerLink from "../lib/authUserOwnerLink.js";
import type * as lib_canonicalJson from "../lib/canonicalJson.js";
import type * as lib_compatibilityRead from "../lib/compatibilityRead.js";
import type * as lib_contractSigning from "../lib/contractSigning.js";
import type * as lib_contractSigningTransaction from "../lib/contractSigningTransaction.js";
import type * as lib_draftContracts from "../lib/draftContracts.js";
import type * as lib_draftCorrection from "../lib/draftCorrection.js";
import type * as lib_draftForecast from "../lib/draftForecast.js";
import type * as lib_draftMode from "../lib/draftMode.js";
import type * as lib_draftRatings from "../lib/draftRatings.js";
import type * as lib_frontendQuery from "../lib/frontendQuery.js";
import type * as lib_jobLifecycle from "../lib/jobLifecycle.js";
import type * as lib_lineupShame from "../lib/lineupShame.js";
import type * as lib_marketPlayer from "../lib/marketPlayer.js";
import type * as lib_matchupPreviewEvidence from "../lib/matchupPreviewEvidence.js";
import type * as lib_matchupProjection from "../lib/matchupProjection.js";
import type * as lib_matchupRating from "../lib/matchupRating.js";
import type * as lib_nhlContractFields from "../lib/nhlContractFields.js";
import type * as lib_nhlContractMerge from "../lib/nhlContractMerge.js";
import type * as lib_nhlContractTalent from "../lib/nhlContractTalent.js";
import type * as lib_nhlIdentity from "../lib/nhlIdentity.js";
import type * as lib_nhlPlayerBioSync from "../lib/nhlPlayerBioSync.js";
import type * as lib_nhlProfileContract from "../lib/nhlProfileContract.js";
import type * as lib_nhlSeasonLink from "../lib/nhlSeasonLink.js";
import type * as lib_nhlSeasonRatings from "../lib/nhlSeasonRatings.js";
import type * as lib_nhlSeasonValueFields from "../lib/nhlSeasonValueFields.js";
import type * as lib_nightlyNhlStatFields from "../lib/nightlyNhlStatFields.js";
import type * as lib_notificationEvents from "../lib/notificationEvents.js";
import type * as lib_notificationValidators from "../lib/notificationValidators.js";
import type * as lib_ownerRankingResearch from "../lib/ownerRankingResearch.js";
import type * as lib_performanceSnapshots from "../lib/performanceSnapshots.js";
import type * as lib_playerDayPerformanceIndex from "../lib/playerDayPerformanceIndex.js";
import type * as lib_playerGrades from "../lib/playerGrades.js";
import type * as lib_playerHistoryProjection from "../lib/playerHistoryProjection.js";
import type * as lib_powerSnapshots from "../lib/powerSnapshots.js";
import type * as lib_preseasonPower from "../lib/preseasonPower.js";
import type * as lib_publicProjection from "../lib/publicProjection.js";
import type * as lib_ratingSeasonYear from "../lib/ratingSeasonYear.js";
import type * as lib_reporterDirectory from "../lib/reporterDirectory.js";
import type * as lib_rosterTenures from "../lib/rosterTenures.js";
import type * as lib_scheduleProjection from "../lib/scheduleProjection.js";
import type * as lib_scheduling from "../lib/scheduling.js";
import type * as lib_standingsProjection from "../lib/standingsProjection.js";
import type * as lib_statWorker from "../lib/statWorker.js";
import type * as lib_teamHistoryProjection from "../lib/teamHistoryProjection.js";
import type * as lib_teamLineup from "../lib/teamLineup.js";
import type * as lib_teamScheduleProjection from "../lib/teamScheduleProjection.js";
import type * as lib_timestamps from "../lib/timestamps.js";
import type * as lib_tradeExecution from "../lib/tradeExecution.js";
import type * as lib_tradeProjection from "../lib/tradeProjection.js";
import type * as lib_tradeTransaction from "../lib/tradeTransaction.js";
import type * as lib_ufaCatalog from "../lib/ufaCatalog.js";
import type * as lib_ufaReconciliation from "../lib/ufaReconciliation.js";
import type * as lib_validators from "../lib/validators.js";
import type * as lib_verifiedPlayerDayRemoval from "../lib/verifiedPlayerDayRemoval.js";
import type * as lib_weeklyEditionInjuries from "../lib/weeklyEditionInjuries.js";
import type * as lib_weeklyEditionPublication from "../lib/weeklyEditionPublication.js";
import type * as lib_workerReport from "../lib/workerReport.js";
import type * as lib_worldJuniors from "../lib/worldJuniors.js";
import type * as lib_yahooOAuth from "../lib/yahooOAuth.js";
import type * as lineupAccounting from "../lineupAccounting.js";
import type * as maintenanceScope from "../maintenanceScope.js";
import type * as matchup from "../matchup.js";
import type * as matchupPreviews from "../matchupPreviews.js";
import type * as nhlContractAnalytics from "../nhlContractAnalytics.js";
import type * as nhlContracts from "../nhlContracts.js";
import type * as nhlPlayerBios from "../nhlPlayerBios.js";
import type * as nhlReviewedSeasonUpgrade from "../nhlReviewedSeasonUpgrade.js";
import type * as nhlSeasonValueFinalization from "../nhlSeasonValueFinalization.js";
import type * as nhlSeasonValues from "../nhlSeasonValues.js";
import type * as nightlyNhlStats from "../nightlyNhlStats.js";
import type * as notificationPush from "../notificationPush.js";
import type * as notificationScanner from "../notificationScanner.js";
import type * as notifications from "../notifications.js";
import type * as performances from "../performances.js";
import type * as playerDayArchive from "../playerDayArchive.js";
import type * as playerDayPerformanceIndex from "../playerDayPerformanceIndex.js";
import type * as playerHistory from "../playerHistory.js";
import type * as playerNews from "../playerNews.js";
import type * as puckpedia from "../puckpedia.js";
import type * as schedule from "../schedule.js";
import type * as standings from "../standings.js";
import type * as statWorker from "../statWorker.js";
import type * as statWorkerState from "../statWorkerState.js";
import type * as stats from "../stats.js";
import type * as teamHistory from "../teamHistory.js";
import type * as timestampMigration from "../timestampMigration.js";
import type * as tradeBlock from "../tradeBlock.js";
import type * as tradeProposals from "../tradeProposals.js";
import type * as trades from "../trades.js";
import type * as ufa from "../ufa.js";
import type * as ufaOdds from "../ufaOdds.js";
import type * as waivers from "../waivers.js";
import type * as weeklyEditionRecords from "../weeklyEditionRecords.js";
import type * as weeklyEditions from "../weeklyEditions.js";
import type * as worldJuniors from "../worldJuniors.js";
import type * as yahoo from "../yahoo.js";
import type * as yahooBackfill from "../yahooBackfill.js";
import type * as yahooConnectionStore from "../yahooConnectionStore.js";
import type * as yahooRosterReconciliation from "../yahooRosterReconciliation.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  authUsers: typeof authUsers;
  awardCalculations: typeof awardCalculations;
  conferenceContest: typeof conferenceContest;
  crons: typeof crons;
  data: typeof data;
  draft: typeof draft;
  externalWorker: typeof externalWorker;
  frontend: typeof frontend;
  gshlImpactRatings: typeof gshlImpactRatings;
  health: typeof health;
  historicalNhlMetadata: typeof historicalNhlMetadata;
  http: typeof http;
  jobCatalog: typeof jobCatalog;
  jobRunner: typeof jobRunner;
  jobs: typeof jobs;
  "lib/activeRoster": typeof lib_activeRoster;
  "lib/activityDays": typeof lib_activityDays;
  "lib/appHealth": typeof lib_appHealth;
  "lib/auth": typeof lib_auth;
  "lib/authUserOwnerLink": typeof lib_authUserOwnerLink;
  "lib/canonicalJson": typeof lib_canonicalJson;
  "lib/compatibilityRead": typeof lib_compatibilityRead;
  "lib/contractSigning": typeof lib_contractSigning;
  "lib/contractSigningTransaction": typeof lib_contractSigningTransaction;
  "lib/draftContracts": typeof lib_draftContracts;
  "lib/draftCorrection": typeof lib_draftCorrection;
  "lib/draftForecast": typeof lib_draftForecast;
  "lib/draftMode": typeof lib_draftMode;
  "lib/draftRatings": typeof lib_draftRatings;
  "lib/frontendQuery": typeof lib_frontendQuery;
  "lib/jobLifecycle": typeof lib_jobLifecycle;
  "lib/lineupShame": typeof lib_lineupShame;
  "lib/marketPlayer": typeof lib_marketPlayer;
  "lib/matchupPreviewEvidence": typeof lib_matchupPreviewEvidence;
  "lib/matchupProjection": typeof lib_matchupProjection;
  "lib/matchupRating": typeof lib_matchupRating;
  "lib/nhlContractFields": typeof lib_nhlContractFields;
  "lib/nhlContractMerge": typeof lib_nhlContractMerge;
  "lib/nhlContractTalent": typeof lib_nhlContractTalent;
  "lib/nhlIdentity": typeof lib_nhlIdentity;
  "lib/nhlPlayerBioSync": typeof lib_nhlPlayerBioSync;
  "lib/nhlProfileContract": typeof lib_nhlProfileContract;
  "lib/nhlSeasonLink": typeof lib_nhlSeasonLink;
  "lib/nhlSeasonRatings": typeof lib_nhlSeasonRatings;
  "lib/nhlSeasonValueFields": typeof lib_nhlSeasonValueFields;
  "lib/nightlyNhlStatFields": typeof lib_nightlyNhlStatFields;
  "lib/notificationEvents": typeof lib_notificationEvents;
  "lib/notificationValidators": typeof lib_notificationValidators;
  "lib/ownerRankingResearch": typeof lib_ownerRankingResearch;
  "lib/performanceSnapshots": typeof lib_performanceSnapshots;
  "lib/playerDayPerformanceIndex": typeof lib_playerDayPerformanceIndex;
  "lib/playerGrades": typeof lib_playerGrades;
  "lib/playerHistoryProjection": typeof lib_playerHistoryProjection;
  "lib/powerSnapshots": typeof lib_powerSnapshots;
  "lib/preseasonPower": typeof lib_preseasonPower;
  "lib/publicProjection": typeof lib_publicProjection;
  "lib/ratingSeasonYear": typeof lib_ratingSeasonYear;
  "lib/reporterDirectory": typeof lib_reporterDirectory;
  "lib/rosterTenures": typeof lib_rosterTenures;
  "lib/scheduleProjection": typeof lib_scheduleProjection;
  "lib/scheduling": typeof lib_scheduling;
  "lib/standingsProjection": typeof lib_standingsProjection;
  "lib/statWorker": typeof lib_statWorker;
  "lib/teamHistoryProjection": typeof lib_teamHistoryProjection;
  "lib/teamLineup": typeof lib_teamLineup;
  "lib/teamScheduleProjection": typeof lib_teamScheduleProjection;
  "lib/timestamps": typeof lib_timestamps;
  "lib/tradeExecution": typeof lib_tradeExecution;
  "lib/tradeProjection": typeof lib_tradeProjection;
  "lib/tradeTransaction": typeof lib_tradeTransaction;
  "lib/ufaCatalog": typeof lib_ufaCatalog;
  "lib/ufaReconciliation": typeof lib_ufaReconciliation;
  "lib/validators": typeof lib_validators;
  "lib/verifiedPlayerDayRemoval": typeof lib_verifiedPlayerDayRemoval;
  "lib/weeklyEditionInjuries": typeof lib_weeklyEditionInjuries;
  "lib/weeklyEditionPublication": typeof lib_weeklyEditionPublication;
  "lib/workerReport": typeof lib_workerReport;
  "lib/worldJuniors": typeof lib_worldJuniors;
  "lib/yahooOAuth": typeof lib_yahooOAuth;
  lineupAccounting: typeof lineupAccounting;
  maintenanceScope: typeof maintenanceScope;
  matchup: typeof matchup;
  matchupPreviews: typeof matchupPreviews;
  nhlContractAnalytics: typeof nhlContractAnalytics;
  nhlContracts: typeof nhlContracts;
  nhlPlayerBios: typeof nhlPlayerBios;
  nhlReviewedSeasonUpgrade: typeof nhlReviewedSeasonUpgrade;
  nhlSeasonValueFinalization: typeof nhlSeasonValueFinalization;
  nhlSeasonValues: typeof nhlSeasonValues;
  nightlyNhlStats: typeof nightlyNhlStats;
  notificationPush: typeof notificationPush;
  notificationScanner: typeof notificationScanner;
  notifications: typeof notifications;
  performances: typeof performances;
  playerDayArchive: typeof playerDayArchive;
  playerDayPerformanceIndex: typeof playerDayPerformanceIndex;
  playerHistory: typeof playerHistory;
  playerNews: typeof playerNews;
  puckpedia: typeof puckpedia;
  schedule: typeof schedule;
  standings: typeof standings;
  statWorker: typeof statWorker;
  statWorkerState: typeof statWorkerState;
  stats: typeof stats;
  teamHistory: typeof teamHistory;
  timestampMigration: typeof timestampMigration;
  tradeBlock: typeof tradeBlock;
  tradeProposals: typeof tradeProposals;
  trades: typeof trades;
  ufa: typeof ufa;
  ufaOdds: typeof ufaOdds;
  waivers: typeof waivers;
  weeklyEditionRecords: typeof weeklyEditionRecords;
  weeklyEditions: typeof weeklyEditions;
  worldJuniors: typeof worldJuniors;
  yahoo: typeof yahoo;
  yahooBackfill: typeof yahooBackfill;
  yahooConnectionStore: typeof yahooConnectionStore;
  yahooRosterReconciliation: typeof yahooRosterReconciliation;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
