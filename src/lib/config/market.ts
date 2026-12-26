// Yahoo owns waiver claims and trades. Listings and offseason UFA signing stay here.
export const marketPolicy = {
  usesYahoo: () => true,
};

export function requireInAppTransactions() {
  if (marketPolicy.usesYahoo()) {
    throw new Error("Use Yahoo Fantasy for waiver claims and trades.");
  }
}
