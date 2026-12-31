import {
  assignLineup,
  buildLineupStructureFromRosterSpots,
  isEligibleForPosition,
  optimizeLineup,
  validateTeamDayRoster,
} from "../../../../src/lib/utils/domain/lineup-optimizer";
import type { LineupSlot } from "../../../../src/lib/types/lineup";
import type { DatabaseRecord } from "@gshl-lib/data/records";

const builder = {
  optimizeLineup: (
    players: DatabaseRecord[],
    slots?: readonly LineupSlot[],
  ): DatabaseRecord[] => optimizeLineup(players, slots),
  buildLineupStructureFromRosterSpots,
  findBestLineup: (
    players: DatabaseRecord[],
    _skipValidation = false,
    slots?: readonly LineupSlot[],
  ) => assignLineup(players, slots),
  internals: {
    buildLineupStructureFromRosterSpots,
    isEligibleForPosition,
    validateTeamDayRoster,
  },
};
export function getLineupBuilder() {
  return Promise.resolve(builder);
}
