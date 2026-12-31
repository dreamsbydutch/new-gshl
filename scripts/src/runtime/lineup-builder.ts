import type { DatabaseRecord } from "../integrations/data/records";
import type {
  LineupSlot,
  LineupMode,
  RatedPlayer,
} from "../../../src/lib/types/lineup";
import {
  eligibleForSlot,
  lineupPositions,
  isStartingPosition,
  lineupFlag,
  lineupPosition,
  lineupSlots,
  matchLineup,
  storedRating,
} from "../../../src/lib/utils/domain/lineup";
import { computePlayerDayLineupFlags } from "../../../src/lib/utils/domain/lineup-flags";

function candidate(row: DatabaseRecord): RatedPlayer {
  const daily = lineupPosition(row.dailyPos);
  const played = lineupFlag(row.GP) === "1";
  return {
    id: String(row.playerId ?? ""),
    positions: lineupPositions(row.nhlPos),
    rating: storedRating(row.Rating, null),
    played,
    starter: played && isStartingPosition(daily) ? daily : undefined,
  };
}

export const lineupBuilder = {
  buildLineupStructureFromRosterSpots: lineupSlots,
  findBestLineup(
    rows: DatabaseRecord[],
    _skipValidation = false,
    slots: readonly LineupSlot[] = lineupSlots(),
  ) {
    return Object.fromEntries(
      matchLineup(
        rows.map((row) => ({
          ...candidate(row),
          played: false,
          starter: undefined,
        })),
        slots,
      ),
    );
  },
  optimizeLineup(
    rows: DatabaseRecord[],
    slots: readonly LineupSlot[] = lineupSlots(),
    mode: LineupMode = "pin-slots",
  ): DatabaseRecord[] {
    const players = rows.map(candidate);
    const full = matchLineup(players, slots, mode);
    const best = matchLineup(
      players.filter((p) => p.played),
      slots,
    );
    return rows.map((row, i) => {
      const p = players[i]!;
      const result = {
        ...row,
        fullPos: full.get(p.id) ?? "BN",
        bestPos: best.get(p.id) ?? "BN",
        GS: p.starter ? 1 : "",
      };
      const { MS, BS } = computePlayerDayLineupFlags(result);
      return { ...result, MS: MS ? 1 : "", BS: BS ? 1 : "" };
    });
  },
  internals: {
    isEligibleForPosition: (row: DatabaseRecord, eligible: string[]) =>
      eligibleForSlot(lineupPositions(row.nhlPos), eligible),
    buildLineupStructureFromRosterSpots: lineupSlots,
  },
};
