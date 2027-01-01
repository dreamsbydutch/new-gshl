import type { Contract, DraftHubStatus, Season } from "@gshl-types";
import type { LeagueActivityEvent } from "../../types/league-activity";
import { normalizeDateOnlyValue } from "../core/date";
import {
  getContractCoveredSeasonIds,
  orderContractSeasons,
} from "../domain/contracts";
import { calculateContractCapSpaceWindow } from "./contract-table";
import {
  buildLeagueOfficeNavigationHref,
  buildLockerRoomNavigationHref,
} from "./contextual-navigation";
import { groupLeagueActivity } from "./league-activity";
import { isUfaOfferWindowOpen, resolveUfaSigningSeason } from "./ufa-deadline";

export const HOME_LEAGUE_ACTIVITY_PREVIEW_LIMIT = 5;
export const HOME_LEAGUE_ACTIVITY_QUERY_LIMIT = 12;
export const HOME_RECENT_ACTIVITY_LIMIT = 4;
export const HOME_MOCK_DRAFT_PREVIEW_LIMIT = 4;
export const HOME_POWER_RANKINGS_LIMIT = 8;
export const HOME_UFA_PREVIEW_LIMIT = 5;

/** Promote the draft for one week before its start and three days afterward. */
export function isHomeDraftHubVisible(
  draftStartAt: string | null | undefined,
  now: Date,
  status?: DraftHubStatus,
): boolean {
  const startsAt = draftStartAt ? Date.parse(draftStartAt) : Number.NaN;
  const currentTime = now.getTime();
  if (!Number.isFinite(startsAt) || !Number.isFinite(currentTime)) return false;
  if (status === "on_clock" || status === "commissioner_required") return true;
  const day = 24 * 60 * 60 * 1000;
  return currentTime >= startsAt - 7 * day && currentTime < startsAt + 3 * day;
}

export function resolveWeekPhase(
  start: string | null,
  end: string | null,
  today: string,
): "upcoming" | "current" | "completed" {
  if (start && today < start) return "upcoming";
  return end && today > end ? "completed" : "current";
}

/** Says where a week stands, e.g. "This week · 3 days left". */
export function describeWeekTiming(
  start: string | null,
  end: string | null,
  today: string,
): string {
  const phase = resolveWeekPhase(start, end, today);
  if (phase === "upcoming") return "Next";
  if (phase === "completed") return "Previous";
  if (!end) return "This week";
  const days = Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "This week · Last day";
  return `This week · ${days} ${days === 1 ? "day" : "days"} left`;
}

/** Returns the compact activity inventory until the reader expands it. */
export function selectHomeLeagueActivity<T>(
  entries: readonly T[],
  expanded: boolean,
): T[] {
  return expanded
    ? [...entries]
    : entries.slice(0, HOME_LEAGUE_ACTIVITY_PREVIEW_LIMIT);
}

/** Keeps the first few first-round projections as a representative preview. */
export function selectHomeMockDraftPreview<
  T extends { pick: { round: string } },
>(entries: readonly T[]): T[] {
  return entries
    .filter((entry) => Number(entry.pick.round) === 1)
    .slice(0, HOME_MOCK_DRAFT_PREVIEW_LIMIT);
}

/** Returns a compact, immutable preview while preserving ranking order. */
export function selectHomePowerRankingPreview<T>(entries: readonly T[]): T[] {
  return entries.slice(0, HOME_POWER_RANKINGS_LIMIT);
}

/** Limits Home to a decision-ready sample; League Office owns the full pool. */
export function selectHomeUfaPreview<T>(entries: readonly T[]): T[] {
  return entries.slice(0, HOME_UFA_PREVIEW_LIMIT);
}

/** Returns whether the Summer Free Agency window is currently open for these seasons. */
export function isHomeUfaWindowOpen(
  seasons: readonly Season[],
  now: Date = new Date(),
): boolean {
  const activeSeason = resolveUfaSigningSeason(seasons, now.getTime());
  if (!activeSeason) return false;
  const orderedSeasons = orderContractSeasons([...seasons]);
  const signingIndex = orderedSeasons.findIndex(
    (season) => season.id === activeSeason.id,
  );
  const nextSeason =
    signingIndex >= 0 ? (orderedSeasons[signingIndex + 1] ?? null) : null;
  return isUfaOfferWindowOpen(
    activeSeason.signingEndDate,
    nextSeason?.draftStartAt ?? activeSeason.draftStartAt,
    now.getTime(),
  );
}

/** Builds the compact homepage "Needs attention" items from contracts and pending UFA offers. */
export function buildHomeOwnerAttention(options: {
  ownerId: string;
  season: Season;
  seasons: readonly Season[];
  contracts: readonly Contract[];
  pendingOffers: readonly {
    seasonId: string;
    contractLength: number;
    salary: number;
  }[];
  nowMs?: number;
}): { label: string; href: string }[] {
  const {
    ownerId,
    season,
    seasons,
    contracts,
    pendingOffers,
    nowMs = Date.now(),
  } = options;
  const viewContracts = buildLockerRoomNavigationHref("", {
    view: "salary",
    owner: ownerId,
    season: season.id,
  });
  const reviewOffer = buildLeagueOfficeNavigationHref("", {
    view: "freeAgents",
    season: season.id,
  });

  const capWindow = calculateContractCapSpaceWindow([...contracts], season, [
    ...seasons,
  ]);
  const primaryCap = capWindow[0];
  let reservedForPrimary = 0;
  if (primaryCap) {
    for (const offer of pendingOffers) {
      const covered = getContractCoveredSeasonIds(
        { seasonId: offer.seasonId, contractLength: offer.contractLength },
        [...seasons],
      );
      if (covered.includes(String(season.id))) {
        reservedForPrimary += offer.salary;
      }
    }
  }

  const expiryCutoff = nowMs + 30 * 86_400_000;
  const latestExpiryByPlayer = new Map<string, string>();
  for (const contract of contracts) {
    if (
      contract.expiryStatus === "Buyout" ||
      contract.expiryStatus === "Retired"
    )
      continue;
    const expiry = normalizeDateOnlyValue(
      contract.capHitEndDate ?? contract.expiryDate,
    );
    if (!expiry) continue;
    const playerId = String(contract.playerId);
    const existing = latestExpiryByPlayer.get(playerId);
    if (!existing || expiry > existing) {
      latestExpiryByPlayer.set(playerId, expiry);
    }
  }
  let contractsDueCount = 0;
  for (const expiry of latestExpiryByPlayer.values()) {
    const parsed = Date.parse(expiry);
    if (parsed >= nowMs && parsed <= expiryCutoff) contractsDueCount += 1;
  }

  const attention: { label: string; href: string }[] = [];
  if (primaryCap && primaryCap.remaining - reservedForPrimary < 0) {
    attention.push({
      label: "Your team is over the cap",
      href: viewContracts,
    });
  }
  if (pendingOffers.length) {
    attention.push({
      label: `${pendingOffers.length} pending free-agent offer${pendingOffers.length === 1 ? "" : "s"}`,
      href: reviewOffer,
    });
  }
  if (contractsDueCount > 0) {
    attention.push({
      label: `${contractsDueCount} contract${contractsDueCount === 1 ? "" : "s"} expiring within 30 days`,
      href: viewContracts,
    });
  }
  return attention;
}

export function prioritizeHomeActivity(
  events: readonly LeagueActivityEvent[],
  teamId?: string,
  opponentId?: string,
  contenderIds: readonly string[] = [],
) {
  const involved = (event: LeagueActivityEvent, id: string | undefined) =>
    Boolean(
      id &&
        (event.teamId === id ||
          event.trade?.teamA.id === id ||
          event.trade?.teamB.id === id),
    );
  const priority = (event: LeagueActivityEvent) =>
    involved(event, teamId)
      ? 0
      : involved(event, opponentId)
        ? 1
        : contenderIds.some((id) => involved(event, id))
          ? 2
          : 3;
  const sorted = [...events].sort(
    (a, b) =>
      priority(a) - priority(b) ||
      b.date.localeCompare(a.date) ||
      a.id.localeCompare(b.id),
  );
  return groupLeagueActivity(sorted);
}

/** Pin the owner?s game while preserving the server?s matchup quality order. */
export function orderHomeMatchups<
  T extends { homeTeamId: string; awayTeamId: string },
>(matchups: readonly T[], ownerTeamId?: string) {
  return matchups
    .map((matchup) => {
      return {
        matchup,
        isOwn:
          matchup.homeTeamId === ownerTeamId ||
          matchup.awayTeamId === ownerTeamId,
      };
    })
    .sort((a, b) => Number(b.isOwn) - Number(a.isOwn));
}
