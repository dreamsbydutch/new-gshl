import { groupByKey } from "../core/array";
import { getSeasonString, normalizeDateOnlyValue } from "../core/date";
import type {
  Contract,
  Franchise,
  GSHLTeam,
  Player,
  Season,
  UfaPublicGroup,
  UfaPublicOffer,
  UfaStatView,
} from "@gshl-types";
import {
  contractCapLimit,
  getContractCoveredSeasonIds,
  hasContractContinuity,
  isDraftBoundAfterSecondContract,
  isUnsignedForSigningSeason,
  orderContractSeasons,
} from "../domain/contracts";
import { isUfaOfferWindowOpen, UFA_OFFER_MS } from "./ufa-deadline";
import { HOME_UFA_PREVIEW_LIMIT } from "./home-dashboard";

export { UFA_OFFER_MS } from "./ufa-deadline";

export function calculateUfaSalary(baseSalary: unknown): number {
  const parsed = Number(baseSalary);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 1.25) : 0;
}

export function formatUfaSigningDate(date: string): string {
  const normalized = normalizeDateOnlyValue(date) ?? date;
  const parsed = new Date(`${normalized}T12:00:00.000Z`);
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(parsed);
}

export function getUfaWindow(
  season: Pick<Season, "signingEndDate"> | null,
  referenceDate = new Date(),
  upcomingSeason: Pick<Season, "draftStartAt"> | null = null,
) {
  const now = referenceDate.getTime();
  const isOpen = isUfaOfferWindowOpen(
    season?.signingEndDate,
    upcomingSeason?.draftStartAt,
    now,
  );
  return {
    isOpen,
    deadlineForFirstOffer: isOpen ? now + UFA_OFFER_MS : null,
  };
}

export {
  calculateUfaProbabilities,
  calculateUfaFitScore,
} from "../domain/ufa-odds";

export function selectUfaOffer(
  probabilities: Array<{ id: string; probability: number }>,
  roll: number,
) {
  if (!probabilities.length) return null;
  let cumulative = 0;
  for (const entry of probabilities) {
    cumulative += entry.probability;
    if (roll < cumulative) return entry.id;
  }
  return probabilities.at(-1)!.id;
}

export function rankUfas<
  T extends Pick<Player, "fullName"> & {
    salary: number;
    overallRating?: number | null;
  },
>(players: T[]): T[] {
  return [...players].sort(
    (left, right) =>
      right.salary - left.salary ||
      Number(right.overallRating ?? 0) - Number(left.overallRating ?? 0) ||
      left.fullName.localeCompare(right.fullName),
  );
}

export function selectTopAffordableUfas<
  T extends { affordableTerms: readonly unknown[] },
>(players: T[], limit = 15): T[] {
  return selectAffordableUfas(players).slice(0, limit);
}

export function selectAffordableUfas<
  T extends { affordableTerms: readonly unknown[] },
>(players: T[]): T[] {
  return players.filter((player) => player.affordableTerms.length > 0);
}

export function resolveUfaViewerContext<
  TFranchise extends Pick<Franchise, "id" | "ownerId" | "isActive">,
  TTeam extends Pick<GSHLTeam, "franchiseId" | "seasonId">,
>(options: {
  ownerId: string | undefined;
  signingSeasonId: string | undefined;
  franchises: TFranchise[];
  teams: TTeam[];
}) {
  const { ownerId, signingSeasonId, franchises, teams } = options;
  const ownerFranchise = franchises.find(
    (franchise) =>
      String(franchise.ownerId) === String(ownerId ?? "") && franchise.isActive,
  );
  const ownerTeam = teams.find(
    (team) =>
      String(team.franchiseId) === String(ownerFranchise?.id ?? "") &&
      String(team.seasonId) === String(signingSeasonId ?? ""),
  );

  return {
    ownerFranchise,
    ownerTeam,
    isSignedInOwner: Boolean(ownerId && ownerFranchise && ownerTeam),
  };
}

interface UfaCapOptions {
  signingSeason: Season | null;
  seasons: Season[];
  contracts: Contract[];
  ownerId: string | undefined;
  groups: Array<Pick<UfaPublicGroup, "id" | "seasonId">>;
  offers: Array<
    Pick<
      UfaPublicOffer,
      "contractLength" | "groupId" | "isMine" | "salary" | "status"
    >
  >;
}

export function buildUfaCatalogCandidates<
  TPlayer extends Pick<
    Player,
    "id" | "fullName" | "isActive" | "overallRk" | "overallRating" | "salary"
  >,
>(
  options: UfaCapOptions & {
    players: TPlayer[];
  },
): Array<{
  player: TPlayer;
  salary: number;
  affordableTerms: Array<1 | 2 | 3>;
  nextContractExpiryStatus: "RFA" | "UFA";
}> {
  const { players, signingSeason, seasons } = options;
  if (!signingSeason) return [];
  const contractsByPlayer = groupByKey(options.contracts, (contract) =>
    String(contract.playerId),
  );
  const affordableTerms = ufaTermSelector(options);

  return rankUfas(
    players.flatMap((player) => {
      const contracts = contractsByPlayer.get(String(player.id)) ?? [];
      const salary = calculateUfaSalary(player.salary);
      if (
        !player.isActive ||
        !isEligibleUfaRank(player) ||
        !isUnsignedForSigningSeason(
          String(player.id),
          String(signingSeason.id),
          contracts,
          seasons,
        ) ||
        isDraftBoundAfterSecondContract(
          String(player.id),
          signingSeason,
          contracts,
        ) ||
        salary <= 0
      ) {
        return [];
      }

      return [
        {
          player,
          fullName: player.fullName,
          overallRating: player.overallRating,
          salary,
          nextContractExpiryStatus: hasContractContinuity(
            String(player.id),
            String(signingSeason.id),
            contracts,
            seasons,
          )
            ? ("UFA" as const)
            : ("RFA" as const),
          affordableTerms: affordableTerms(salary),
        },
      ];
    }),
  ).map(({ player, salary, affordableTerms, nextContractExpiryStatus }) => ({
    player,
    salary,
    affordableTerms,
    nextContractExpiryStatus,
  }));
}

export function selectUfaHomeCatalogPlayerIds<
  TPlayer extends { id: unknown },
>(options: {
  candidates: Array<{
    player: TPlayer;
    affordableTerms: readonly unknown[];
  }>;
  isSignedInOwner: boolean;
  offerGroupPlayerIds: readonly unknown[];
  limit?: number;
}): string[] {
  const {
    candidates,
    isSignedInOwner,
    offerGroupPlayerIds,
    limit = HOME_UFA_PREVIEW_LIMIT,
  } = options;
  const requestedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.trunc(limit))
    : HOME_UFA_PREVIEW_LIMIT;
  const visibleCandidates = isSignedInOwner
    ? selectAffordableUfas(candidates)
    : candidates;

  return [
    ...new Set([
      ...visibleCandidates
        .slice(0, requestedLimit)
        .map(({ player }) => String(player.id)),
      ...offerGroupPlayerIds.map(String),
    ]),
  ];
}

export function isEligibleUfaRank(player: Pick<Player, "overallRk">): boolean {
  const rank = Number(player.overallRk);
  return Number.isFinite(rank) && rank >= 1 && rank <= 500;
}

export function formatUfaStat(
  stats: UfaStatView | null,
  key: keyof UfaStatView,
): string {
  const gamesPlayed = Number(stats?.GP);
  if (!Number.isFinite(gamesPlayed) || gamesPlayed <= 0) return "—";

  const value = stats?.[key];
  return value == null || value === "" ? "—" : String(value);
}

export function getAffordableUfaTerms(
  options: UfaCapOptions & { salary: number },
) {
  return ufaTermSelector(options)(options.salary);
}

// All candidates share the same commitments and pending offers.
function ufaTermSelector(options: UfaCapOptions) {
  const { ownerId, signingSeason, seasons, contracts, groups, offers } =
    options;
  if (!ownerId || !signingSeason) return () => [];

  const orderedSeasons = orderContractSeasons(seasons);
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const reservedCapBySeasonId = new Map<string, number>();

  offers
    .filter((offer) => offer.isMine && offer.status === "pending")
    .forEach((offer) => {
      const group = groupById.get(offer.groupId);
      if (!group) return;
      getContractCoveredSeasonIds(
        {
          seasonId: group.seasonId,
          contractLength: offer.contractLength,
        },
        orderedSeasons,
      ).forEach((seasonId) => {
        reservedCapBySeasonId.set(
          seasonId,
          (reservedCapBySeasonId.get(seasonId) ?? 0) + offer.salary,
        );
      });
    });

  const limits = ([1, 2, 3] as const).flatMap((contractLength) => {
    const { coveredSeasonIds, availableCapSpace } = contractCapLimit({
      ownerId,
      signingSeasonId: String(signingSeason.id),
      contractLength,
      contracts,
      seasons: orderedSeasons,
      reservedCapBySeasonId,
    });
    return coveredSeasonIds.length === contractLength
      ? [{ contractLength, availableCapSpace }]
      : [];
  });
  return (salary: number) =>
    limits
      .filter((limit) => salary > 0 && salary <= limit.availableCapSpace)
      .map((limit) => limit.contractLength);
}

export function indexLatestUfaNhlStats<
  T extends { playerId: string | number; seasonId: string | number },
>(
  stats: T[],
  seasons: Array<{ id: string | number; year: unknown }>,
  signingSeasonYear?: unknown,
): Map<string, T> {
  const seasonYearById = new Map(
    seasons.map((season) => [String(season.id), Number(season.year)]),
  );
  const maximumYear = Number(signingSeasonYear);
  const eligible = stats.flatMap((row) => {
    const year = seasonYearById.get(String(row.seasonId));
    if (
      year === undefined ||
      !Number.isFinite(year) ||
      (Number.isFinite(maximumYear) && year > maximumYear)
    ) {
      return [];
    }
    return [{ row, year }];
  });
  let latestYear = Number.NEGATIVE_INFINITY;
  for (const entry of eligible) {
    if (entry.year > latestYear) latestYear = entry.year;
  }

  return new Map(
    eligible
      .filter(({ year }) => year === latestYear)
      .map(({ row }) => [String(row.playerId), row]),
  );
}

export function ufaStatSeasons(
  seasons: readonly Pick<Season, "id" | "year">[],
  latestId: string | undefined,
) {
  const latestYear = Number(seasons.find((s) => s.id === latestId)?.year);
  if (!Number.isFinite(latestYear)) return [];
  return seasons
    .filter((s) => Number(s.year) <= latestYear)
    .sort((a, b) => Number(b.year) - Number(a.year))
    .map(({ id, year }) => ({
      id,
      label: getSeasonString(Number(year) - 1),
    }));
}
