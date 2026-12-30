import type {
  Contract,
  MarketCapSeasonProjection,
  MarketPositionGroup,
  MarketPositionPlayer,
  MarketPositionSlot,
  Player,
  PlayerPositionGroup,
  Season,
  TeamMarketSnapshotData,
  TradeAsset,
  TradeCapImpactSeason,
  TradePlayerAsset,
} from "@gshl-types";
import { toNullableNumber, toNumber } from "../core/data";
import { SALARY_CAP } from "../domain/constants";
import {
  doesContractAffectSeason,
  isBuyoutContract,
  isPlayingContract,
  orderContractSeasons,
} from "../domain/contracts";
import { isTradePlayer } from "./trade-block";

const POSITION_SLOTS: ReadonlyArray<{
  slot: MarketPositionSlot;
  filterGroup: PlayerPositionGroup;
  label: string;
  targetStarters: number;
}> = [
  { slot: "C", filterGroup: "F", label: "Center", targetStarters: 2 },
  { slot: "LW", filterGroup: "F", label: "Left Wing", targetStarters: 2 },
  { slot: "RW", filterGroup: "F", label: "Right Wing", targetStarters: 2 },
  { slot: "D", filterGroup: "D", label: "Defense", targetStarters: 4 },
  { slot: "G", filterGroup: "G", label: "Goalie", targetStarters: 2 },
] as const;

function formatShortSeasonLabel(year: number): string {
  const start = String(year - 1).slice(-2);
  const end = String(year).slice(-2);
  return `${start}-${end}`;
}

function playerSlots(
  player: Pick<Player, "nhlPos" | "posGroup">,
): MarketPositionSlot[] {
  const raw = Array.isArray(player.nhlPos)
    ? player.nhlPos
    : player.nhlPos
      ? [player.nhlPos]
      : [];
  const slots = new Set<MarketPositionSlot>();
  for (const token of raw) {
    const normalized = String(token).trim().toUpperCase();
    if (
      normalized === "C" ||
      normalized === "LW" ||
      normalized === "RW" ||
      normalized === "D" ||
      normalized === "G"
    ) {
      slots.add(normalized);
    }
  }
  if (!slots.size) {
    if (player.posGroup === "D") slots.add("D");
    else if (player.posGroup === "G") slots.add("G");
    else slots.add("C");
  }
  return [...slots];
}

function resolvePositionStatus(
  playerCount: number,
  targetStarters: number,
  averageStarterRating: number | null,
): MarketPositionGroup["status"] {
  if (playerCount < targetStarters) return "hole";
  if (averageStarterRating != null && averageStarterRating < 58) return "hole";
  if (
    playerCount === targetStarters ||
    (averageStarterRating != null && averageStarterRating < 68)
  ) {
    return "thin";
  }
  if (averageStarterRating != null && averageStarterRating >= 78)
    return "strong";
  return "solid";
}

export function buildTeamMarketSnapshot({
  players,
  contracts,
  seasons,
  baseSeason,
  seasonCount = 3,
}: {
  players: readonly Player[];
  contracts: readonly Contract[];
  seasons: readonly Season[];
  baseSeason?: Season | null;
  seasonCount?: number;
}): TeamMarketSnapshotData {
  const baseYear =
    toNullableNumber(baseSeason?.year) ??
    toNullableNumber(seasons.find((s) => s.isActive && !s.nhlOnly)?.year) ??
    new Date().getUTCFullYear() + 1;

  const targetSeasons: Array<{ year: number; season: Season }> = [];
  for (let offset = 0; offset < seasonCount; offset += 1) {
    const year = baseYear + offset;
    const existing = seasons.find(
      (s) => !s.nhlOnly && toNullableNumber(s.year) === year,
    );
    const season: Season = existing ?? {
      id: `projected-${year}`,
      year,
      name: formatShortSeasonLabel(year),
      categories: baseSeason?.categories ?? [],
      rosterSpots: baseSeason?.rosterSpots ?? [],
      startDate: `${year - 1}-09-01`,
      endDate: `${year}-06-30`,
      isActive: false,
      usesLegacyTies: false,
      signingEndDate: `${year}-06-30`,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    };
    targetSeasons.push({ year, season });
  }

  const existingSeasonIds = new Set(seasons.map((s) => s.id));
  const allSeasons = orderContractSeasons([
    ...seasons,
    ...targetSeasons
      .map((entry) => entry.season)
      .filter((s) => !existingSeasonIds.has(s.id)),
  ]);

  const activeContractByPlayerId = new Map<string, Contract>();
  const capSeasons: MarketCapSeasonProjection[] = targetSeasons.map(
    ({ year, season }, offset) => {
      let activeCap = 0;
      let buyoutCap = 0;
      const signedPlayerIds = new Set<string>();

      for (const contract of contracts) {
        if (!doesContractAffectSeason(contract, season, allSeasons)) continue;
        const cap = toNumber(contract.capHit ?? contract.contractSalary, 0);
        if (isBuyoutContract(contract)) {
          buyoutCap += cap;
        } else if (isPlayingContract(contract)) {
          activeCap += cap;
          if (contract.playerId) {
            const pid = String(contract.playerId);
            signedPlayerIds.add(pid);
            if (offset === 0) activeContractByPlayerId.set(pid, contract);
          }
        }
      }

      const committed = activeCap + buyoutCap;
      const remaining = SALARY_CAP - committed;
      return {
        year,
        label: formatShortSeasonLabel(year),
        committed,
        activeCap,
        buyoutCap,
        remaining,
        signedCount: signedPlayerIds.size,
        utilizationPct: Math.max(
          0,
          Math.min(100, Math.round((committed / SALARY_CAP) * 100)),
        ),
        overCap: committed > SALARY_CAP,
      };
    },
  );

  const activeRoster = players.filter((player) => player.isActive);
  const bySlot = new Map<MarketPositionSlot, MarketPositionPlayer[]>(
    POSITION_SLOTS.map(({ slot }) => [slot, []]),
  );

  for (const player of activeRoster) {
    const contract = activeContractByPlayerId.get(String(player.id));
    const entry: MarketPositionPlayer = {
      id: String(player.id),
      fullName: player.fullName,
      overallRating: toNullableNumber(player.overallRating),
      overallRank: toNullableNumber(player.overallRk),
      isUnderContract: Boolean(contract),
      expiryStatus: contract?.expiryStatus ?? null,
    };
    for (const slot of playerSlots(player)) {
      bySlot.get(slot)?.push(entry);
    }
  }

  const positions: MarketPositionGroup[] = POSITION_SLOTS.map(
    ({ slot, filterGroup, label, targetStarters }) => {
      const list = [...(bySlot.get(slot) ?? [])].sort(
        (left, right) =>
          (right.overallRating ?? -Infinity) -
            (left.overallRating ?? -Infinity) ||
          left.fullName.localeCompare(right.fullName),
      );
      const starterRatings = list
        .slice(0, targetStarters)
        .map((p) => p.overallRating)
        .filter((rating): rating is number => rating != null);
      const averageStarterRating = starterRatings.length
        ? Math.round(
            (starterRatings.reduce((sum, r) => sum + r, 0) /
              starterRatings.length) *
              10,
          ) / 10
        : null;
      return {
        slot,
        filterGroup,
        label,
        targetStarters,
        playerCount: list.length,
        averageStarterRating,
        status: resolvePositionStatus(
          list.length,
          targetStarters,
          averageStarterRating,
        ),
        players: list,
      };
    },
  );

  return {
    capSeasons,
    positions,
    totalRosterCount: activeRoster.length,
    contractedCount: activeContractByPlayerId.size,
  };
}

export function matchesMarketPositions(
  player: { nhlPos?: readonly string[]; posGroup?: string | null },
  selectedPositions?: readonly MarketPositionSlot[],
): boolean {
  if (!selectedPositions?.length) return true;
  const positions = (player.nhlPos ?? []).map((p) => p.trim().toUpperCase());
  if (positions.length > 0) {
    return selectedPositions.some((slot) => positions.includes(slot));
  }
  return selectedPositions.some((slot) => {
    if (slot === "D") return player.posGroup === "D";
    if (slot === "G") return player.posGroup === "G";
    return player.posGroup === "F";
  });
}

export function projectTradeCapImpact({
  capSeasons,
  outgoingAssets,
  incomingAssets,
  includeUnchanged = false,
}: {
  capSeasons: readonly MarketCapSeasonProjection[];
  outgoingAssets: readonly TradeAsset[];
  incomingAssets: readonly TradeAsset[];
  includeUnchanged?: boolean;
}): TradeCapImpactSeason[] {
  const outgoingPlayers = outgoingAssets.filter(
    (asset): asset is TradePlayerAsset =>
      isTradePlayer(asset) && asset.isUnderContract,
  );
  const incomingPlayers = incomingAssets.filter(
    (asset): asset is TradePlayerAsset =>
      isTradePlayer(asset) && asset.isUnderContract,
  );
  if (!includeUnchanged && !outgoingPlayers.length && !incomingPlayers.length) {
    return [];
  }

  return capSeasons.map((season, index) => {
    const requiredYears = index + 1;
    let delta = 0; // positive = cap space freed, negative = cap space used
    for (const asset of outgoingPlayers) {
      if ((asset.yearsRemaining ?? 1) >= requiredYears) {
        delta += toNumber(asset.capHit ?? asset.contractSalary, 0);
      }
    }
    for (const asset of incomingPlayers) {
      if ((asset.yearsRemaining ?? 1) >= requiredYears) {
        delta -= toNumber(asset.capHit ?? asset.contractSalary, 0);
      }
    }
    const afterRemaining = season.remaining + delta;
    return {
      year: season.year,
      label: season.label,
      beforeRemaining: season.remaining,
      afterRemaining,
      delta,
      overCap: afterRemaining < 0,
    };
  });
}
