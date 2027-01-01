import { reviewedUpgradeForSeason } from "./lib/nhlReviewedUpgrade";

/** Retains the original, separately pinned 2019 endpoint and argument contract. */
export const upgradeReviewed2019Season = reviewedUpgradeForSeason(20192020);
/** The additional endpoint cannot operate on any season except 2014-15. */
export const upgradeReviewed2014Season = reviewedUpgradeForSeason(20142015);

/** Separate exact-season scopes for refreshed historical source audits. */
export const upgradeReviewed2010Season = reviewedUpgradeForSeason(20102011);
export const upgradeReviewed2011Season = reviewedUpgradeForSeason(20112012);
export const upgradeReviewed2012Season = reviewedUpgradeForSeason(20122013);
