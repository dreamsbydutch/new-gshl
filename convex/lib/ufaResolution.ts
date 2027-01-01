/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
import { utcTimestampToDateKey } from "./timestamps";
import { isPlayingContract } from "../../src/lib/utils/domain/contracts";
import type { UfaOddsData } from "./types/ufaOddsData";
import type { Doc } from "../_generated/dataModel";
import {
  calculateUfaFitScore,
  calculateUfaProbabilities,
} from "../../src/lib/utils/domain/ufa-odds";
import { loadUfaOddsData } from "./ufaOddsData";
import { loadDueUfaOfferGroups } from "./ufaReconciliation";
import { scheduleAfter } from "./scheduling";
import { internal } from "../_generated/api";
import { finiteNumber } from "../../src/lib/utils/core/data";

function percentile(value: number, population: number[]) {
  if (!Number.isFinite(value)) return 0.5;
  let count = 0,
    below = 0,
    equal = 0;
  for (const candidate of population) {
    if (!Number.isFinite(candidate)) continue;
    count++;
    if (candidate < value) below++;
    else if (candidate === value) equal++;
  }
  return count < 2
    ? 0.5
    : Math.max(0, Math.min(1, (below + (equal - 1) / 2) / (count - 1)));
}

export function coveredSeasonIds(contract: any, seasons: any[]) {
  const index = seasons.findIndex((season) => season._id === contract.seasonId);
  const length = finiteNumber(contract.contractLength);
  return index < 0 || length < 1
    ? []
    : seasons.slice(index + 1, index + 1 + length).map((season) => season._id);
}

export function contractAffectsSeason(
  contract: any,
  season: any,
  seasons: any[],
) {
  const seasonStart = utcTimestampToDateKey(season.startDate);
  const seasonEnd = utcTimestampToDateKey(season.endDate);
  const contractStart = utcTimestampToDateKey(contract.startDate);
  const contractEnd = utcTimestampToDateKey(
    contract.capHitEndDate ?? contract.expiryDate,
  );

  if (seasonStart && seasonEnd && contractStart && contractEnd) {
    return contractStart <= seasonEnd && contractEnd >= seasonStart;
  }

  return coveredSeasonIds(contract, seasons).includes(season._id);
}

export async function resolveUfaPlayer(db: any, playerId: string) {
  try {
    const direct = await db.get(playerId);
    if (direct && "fullName" in direct && "isActive" in direct) return direct;
  } catch {
    // Legacy ids are not valid Convex document ids.
  }

  return db
    .query("players")
    .withIndex("by_legacyId", (q: any) => q.eq("legacyId", playerId))
    .first();
}

export function isUnsignedAfterSigningDeadline(
  playerId: any,
  signingSeasonId: any,
  contracts: any[],
  seasons: any[],
) {
  const signingSeason = seasons.find(
    (season) => season._id === signingSeasonId,
  );
  const signingEndDate = utcTimestampToDateKey(signingSeason?.signingEndDate);
  if (signingEndDate) {
    return !contracts.some((contract) => {
      if (contract.playerId !== playerId) return false;
      if (!isPlayingContract(contract)) return false;
      const expiryDate = utcTimestampToDateKey(contract.expiryDate);
      return Boolean(expiryDate && expiryDate > signingEndDate);
    });
  }

  const signingIndex = seasons.findIndex(
    (season) => season._id === signingSeasonId,
  );
  const contractSeason = seasons[signingIndex + 1];
  if (!contractSeason) return false;
  return !contracts.some(
    (contract) =>
      contract.playerId === playerId &&
      isPlayingContract(contract) &&
      coveredSeasonIds(contract, seasons).includes(contractSeason._id),
  );
}

export async function calculateOddsForGroup(
  group: any,
  offers: any[],
  oddsData: UfaOddsData,
) {
  const pending = offers.filter(
    (offer: any) => offer.groupId === group._id && offer.status === "pending",
  );
  if (!pending.length) return { odds: [], factors: new Map<string, unknown>() };

  const {
    contracts,
    franchises,
    matchups,
    orderedSeasons,
    playerById,
    players,
    ladderByOwner,
    teams,
  } = oddsData;
  const signingIndex = orderedSeasons.findIndex(
    (season) => season._id === group.seasonId,
  );
  const { nhlStats, picks } = await oddsData.loadSigningWindow(group.seasonId);
  const player = playerById.get(String(group.playerId));
  const position = String(player?.posGroup ?? "F");
  // loadSigningWindow already selects the latest populated season at or before signing.
  const statByPlayer = new Map(nhlStats.map((row) => [row.playerId, row]));
  const rating = (candidate: Doc<"players">) =>
    finiteNumber(
      statByPlayer.get(candidate._id)?.overallRating,
      finiteNumber(candidate.overallRating),
    );
  const peerRatings = players
    .filter((candidate) => (candidate.posGroup ?? "F") === position)
    .map(rating);
  const playerPercentile = percentile(player ? rating(player) : 0, peerRatings);
  const ratingPopulation = players.map(rating);

  const currentTeams = new Set(
    teams
      .filter((t) => t.seasonId === group.seasonId)
      .map((t) => t.franchiseId),
  );
  const currentOwners = new Set(
    franchises
      .filter((f) => currentTeams.has(f._id))
      .map((f) => String(f.ownerId)),
  );
  const ladderPopulation = [...currentOwners].flatMap((id) => {
    const rating = ladderByOwner.get(id);
    return rating === undefined ? [] : [rating];
  });

  const draftRawByFranchise = new Map<string, number>();
  for (const franchise of franchises) {
    let raw = 0;
    [1, 2, 3].forEach((offset, idx) => {
      const season = orderedSeasons[signingIndex + offset];
      if (!season) return;
      const seasonTeamIds = new Set(
        teams
          .filter(
            (team: any) =>
              team.franchiseId === franchise._id &&
              team.seasonId === season._id,
          )
          .map((team: any) => String(team._id)),
      );
      const multiplier = [1, 0.7, 0.5][idx] ?? 0;
      picks
        .filter(
          (pick: any) =>
            pick.seasonId === season._id &&
            !pick.playerId &&
            seasonTeamIds.has(String(pick.gshlTeamId)),
        )
        .forEach((pick: any) => {
          raw +=
            (Math.max(1, 16 - finiteNumber(pick.round, 15)) / 15) * multiplier;
        });
    });
    draftRawByFranchise.set(String(franchise._id), raw);
  }
  const draftPopulation = [...draftRawByFranchise.values()];
  const performanceRawByFranchise = new Map<string, number>();
  for (const franchise of franchises) {
    const priorSeason = orderedSeasons[Math.max(0, signingIndex - 1)];
    const priorTeam = teams.find(
      (team: any) =>
        team.franchiseId === franchise._id &&
        team.seasonId === priorSeason?._id,
    );
    const priorMatches = priorTeam
      ? matchups.filter(
          (matchup: any) =>
            matchup.seasonId === priorTeam.seasonId &&
            (matchup.homeTeamId === priorTeam._id ||
              matchup.awayTeamId === priorTeam._id),
        )
      : [];
    let points = 0;
    let games = 0;
    let playoff = 0.2;
    for (const matchup of priorMatches) {
      const hs = finiteNumber(matchup.homeScore, Number.NaN);
      const as = finiteNumber(matchup.awayScore, Number.NaN);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      const home = matchup.homeTeamId === priorTeam?._id;
      const won = (home && hs > as) || (!home && as > hs);
      const type = String(matchup.gameType);
      if (type === "CC" || type === "NC") {
        games += 1;
        points += hs === as ? 0.5 : won ? 1 : 0;
      } else if (type === "F") playoff = Math.max(playoff, won ? 1 : 0.8);
      else if (type === "SF") playoff = Math.max(playoff, 0.6);
      else if (type === "QF") playoff = Math.max(playoff, 0.4);
    }
    performanceRawByFranchise.set(
      String(franchise._id),
      0.7 * (games ? points / games : 0.5) + 0.3 * playoff,
    );
  }
  const performancePopulation = [...performanceRawByFranchise.values()];
  const factors = new Map<string, unknown>();
  const scores = pending.map((offer: any) => {
    const franchise = franchises.find(
      (candidate: any) => candidate._id === offer.franchiseId,
    );
    const ownerRating = currentOwners.has(String(offer.ownerId))
      ? ladderByOwner.get(String(offer.ownerId))
      : undefined;
    const performance = percentile(
      performanceRawByFranchise.get(String(offer.franchiseId)) ?? 0.5,
      performancePopulation,
    );
    const nextSeasonId = orderedSeasons[signingIndex + 1]?._id;
    const ownerContracts = contracts.filter(
      (contract: any) =>
        contract.ownerId === offer.ownerId &&
        Boolean(
          nextSeasonId &&
            coveredSeasonIds(contract, orderedSeasons).includes(nextSeasonId),
        ),
    );
    const contractedPlayers = ownerContracts
      .map((contract: any) => playerById.get(String(contract.playerId)))
      .filter((candidate): candidate is Doc<"players"> => !!candidate);
    const qualityValues = contractedPlayers
      .map((candidate) => percentile(rating(candidate), ratingPopulation))
      .sort((a, b) => b - a)
      .slice(0, 3);
    const quality = qualityValues.length
      ? qualityValues.reduce((sum: number, value: number) => sum + value, 0) /
        qualityValues.length
      : 0.5;
    const samePosition = contractedPlayers.filter(
      (candidate: any) => String(candidate.posGroup ?? "F") === position,
    ).length;
    const opportunity = samePosition === 0 ? 1 : samePosition === 1 ? 0.5 : 0;
    const ladder =
      ownerRating === undefined
        ? 0.5
        : percentile(ownerRating, ladderPopulation);
    const draft = percentile(
      draftRawByFranchise.get(String(franchise?._id)) ?? 0,
      draftPopulation,
    );
    const term = (finiteNumber(offer.contractLength) - 1) / 2;
    const { score, rosterFit } = calculateUfaFitScore({
      years: offer.contractLength,
      franchisePerformance: performance,
      ownerLadder: ladder,
      draftCapital: draft,
      playerPerformance: playerPercentile,
      rosterQuality: quality,
      positionalOpportunity: opportunity,
    });
    factors.set(String(offer._id), {
      term,
      performance,
      ladder,
      draft,
      playerPerformance: playerPercentile,
      quality,
      opportunity,
      rosterFit,
      score,
    });
    return { id: String(offer._id), score };
  });
  return {
    odds: calculateUfaProbabilities(scores).map(({ id, probability }) => ({
      offerId: id,
      probability,
    })),
    factors,
  };
}

export async function calculateOdds(ctx: any, groupId: any) {
  const db: any = ctx.db;
  const [group, offers] = await Promise.all([
    db.get(groupId),
    db
      .query("ufaOffers")
      .withIndex("by_group", (q: any) => q.eq("groupId", groupId))
      .collect(),
  ]);
  if (!group || !offers.some((offer: any) => offer.status === "pending")) {
    return { odds: [], factors: new Map<string, unknown>() };
  }
  const oddsData = await loadUfaOddsData(db, [group], offers);
  return calculateOddsForGroup(group, offers, oddsData);
}

export async function calculateOddsEntries(
  ctx: any,
  groups: any[],
  offers: any[],
) {
  const openGroups = groups.filter((group: any) => group.status === "open");
  if (!openGroups.length) return [];
  const oddsData = await loadUfaOddsData(ctx.db, openGroups, offers);
  const offersByGroup = new Map<string, any[]>();
  for (const offer of offers) {
    const groupId = String(offer.groupId);
    const current = offersByGroup.get(groupId) ?? [];
    current.push(offer);
    offersByGroup.set(groupId, current);
  }
  return Promise.all(
    openGroups.map(async (group: any) => [
      String(group._id),
      (
        await calculateOddsForGroup(
          group,
          offersByGroup.get(String(group._id)) ?? [],
          oddsData,
        )
      ).odds,
    ]),
  );
}

export async function queueDueGroups(ctx: any) {
  const db: any = ctx.db;
  const now = Date.now();
  const due = await loadDueUfaOfferGroups(db, now);
  for (const group of due) {
    if (group.status !== "open") {
      await db.patch(group._id, {
        status: "open",
        failureReason: undefined,
        updatedAt: now,
      });
    }
    await scheduleAfter(ctx, 0, internal.ufa.resolveGroup, {
      groupId: group._id,
    });
  }
  return { queued: due.length };
}
