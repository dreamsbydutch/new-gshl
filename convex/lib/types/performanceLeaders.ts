import type {
  PerformanceFilters,
  PerformanceRow,
} from "../../../src/lib/types/performances";
import type { CareerAggregate } from "../../../src/lib/types/records";
import type { Id } from "../../_generated/dataModel";

export type SeasonFilters = Omit<PerformanceFilters, "seasonIds">;

export interface RankedSeasons {
  rows: PerformanceRow[];
  careers: [string, CareerAggregate][];
  highlightsOnly: boolean;
  /** Seasons without a current snapshot. */
  missing: Id<"seasons">[];
}
