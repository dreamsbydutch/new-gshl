/** The store once shipped this id as its default owner. */
const LEGACY_DEFAULT_OWNER_ID = "1";

/** Drops the saved season and week, and the old placeholder owner. */
export function migrateNavigationState(saved: unknown) {
  if (typeof saved !== "object" || saved === null) return {};
  const state: Record<string, unknown> = { ...saved };
  delete state.selectedSeasonId;
  delete state.selectedWeekId;
  if (state.selectedOwnerId === LEGACY_DEFAULT_OWNER_ID)
    delete state.selectedOwnerId;
  return state;
}
