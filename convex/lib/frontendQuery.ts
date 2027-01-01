// Compatibility aliases for existing planner callers.
export {
  selectCompatibilityIndexPlan as selectFrontendIndexPlan,
  canTakeRowsBeforeFiltering as canTakeFrontendRowsBeforeFiltering,
} from "./compatibilityRead";
export type { CompatibilityIndexPlan as FrontendIndexPlan } from "./types/compatibilityRead";
