import type { Contract, Player, Season } from "@gshl-types";
import type {
  MarketCapSeasonProjection,
  MarketPositionGroup,
  MarketPositionPlayer,
  MarketPositionSlot,
  TeamMarketSnapshotData,
  TradeCapImpactSeason,
} from "@gshl-lib/types/market-snapshot";
import type { TradeAsset } from "@gshl-lib/types/trades";
import { toNullableNumber, toNumber } from "../core/data";
import { ContractStatus } from "../domain/constants";
import {
  doesContractAffectSeason,
  isPlayingContract,
} from "../domain/contracts";
import { CAP_CEILING } from "./contract-table";
import { isTradePlayer } from "./trade-block";

const POSITION_SLOTS: ReadonlyArray<{
  slot: MarketPositionSlot;
  filterGroup: "F" | "D" | "G";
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

function isBuyoutContract(contract: Contract): boolean {
  if (contract.expiryStatus === ContractStatus.BUYOUT) return true;
  const types = Array.isArray(contract.contractType)
    ? contract.contractType
    : [contract.contractType];
  return types.some((t) => String(t).toUpperCase() === "BUYOUT");
}

function playerSlots(player: Pick<Player, "nhlPos" | "posGroup">): MarketPositionSlot[] {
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
  starterAvgRating: number | null,
): MarketPositionGroup["status"] {
  if (playerCount < targetStarters) return "hole";
  if (starterAvgRating != null && starterAvgRating < 58) return "hole";
  if (
    playerCount === targetStarters ||
    (starterAvgRating != null && starterAvgRating < 68)
  ) {
    return "thin";
  }
  if (starterAvgRating != null && starterAvgRating >= 78) return "strong";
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

  const allSeasons = [
    ...seasons,
    ...targetSeasons
      .map((entry) => entry.season)
      .filter((s) => !seasons.some((existing) => existing.id === s.id)),
  ];

  const capSeasons: MarketCapSeasonProjection[] = targetSeasons.map(
    ({ year, season }) => {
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
          if (contract.playerId) signedPlayerIds.add(String(contract.playerId));
        }
      }

      const committed = activeCap + buyoutCap;
      const remaining = CAP_CEILING - committed;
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
          Math.min(100, Math.round((committed / CAP_CEILING) * 100)),
        ),
        overCap: committed > CAP_CEILING,
      };
    },
  );

  const firstSeason = targetSeasons[0]?.season;
  const activeContractByPlayerId = new Map<string, Contract>();
  for (const contract of contracts) {
    if (
      !firstSeason ||
      !contract.playerId ||
      isBuyoutContract(contract) ||
      !isPlayingContract(contract) ||
      !doesContractAffectSeason(contract, firstSeason, allSeasons)
    ) {
      continue;
    }
    activeContractByPlayerId.set(String(contract.playerId), contract);
  }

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
      const starterAvgRating = starterRatings.length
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
        starterAvgRating,
        status: resolvePositionStatus(
          list.length,
          targetStarters,
          starterAvgRating,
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
}: {
  capSeasons: readonly MarketCapSeasonProjection[];
  outgoingAssets: readonly TradeAsset[];
  incomingAssets: readonly TradeAsset[];
}): TradeCapImpactSeason[] {
  const outgoingPlayers = outgoingAssets.filter(
    (asset) => isTradePlayer(asset) && asset.isUnderContract,
  );
  const incomingPlayers = incomingAssets.filter(
    (asset) => isTradePlayer(asset) && asset.isUnderContract,
  );
  if (!outgoingPlayers.length && !incomingPlayers.length) return [];

  return capSeasons.map((season, index) => {
    const requiredYears = index + 1;
    let delta = 0; // positive = cap space freed, negative = cap space used
    for (const asset of outgoingPlayers) {
      if (!isTradePlayer(asset)) continue;
      if ((asset.yearsRemaining ?? 1) >= requiredYears) {
        delta += asset.capHit ?? asset.contractSalary ?? 0;
      }
    }
    for (const asset of incomingPlayers) {
      if (!isTradePlayer(asset)) continue;
      if ((asset.yearsRemaining ?? 1) >= requiredYears) {
        delta -= asset.capHit ?? asset.contractSalary ?? 0;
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
