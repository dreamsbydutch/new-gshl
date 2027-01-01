"use client";

import { displayPositions } from "@gshl-utils/domain/player-positions";
import { useMemo, useEffect, useState } from "react";
import { useSeasonNhlStats } from "../main/usePlayerStats";
import { groupByKey, keyBy } from "@gshl-utils/core/array";
import { ufaStatSeasons } from "@gshl-utils/features/ufa";
import { useAuthSession } from "../main/useAuthSession";
import { useUfaCatalog, useUfaOfferMutation } from "../main/useUfa";
import type {
  UfaFreeAgentView,
  UfaOfferGroupView,
  UfaOverviewMode,
  UseUfaOverviewResult,
} from "@gshl-types";
import {
  buildUfaCatalogCandidates,
  findNhlTeamByAbbreviation,
  getUfaWindow,
  indexLatestUfaNhlStats,
  normalizeUfaPublicState,
  orderContractSeasons,
  resolveUfaViewerContext,
  selectAffordableUfas,
} from "@gshl-utils";
import { resolveUfaSigningSeason } from "@gshl-utils/features/ufa-deadline";
import type { UseSubmitUfaOfferOptions } from "@gshl-lib/types/hook-feature-options";

export function useUfaOverview(
  mode: UfaOverviewMode = "full",
  enabled = true,
): UseUfaOverviewResult {
  const { session } = useAuthSession();
  const { state: rawState, catalog: rawCatalog } = useUfaCatalog(mode, enabled);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  const state = useMemo(() => normalizeUfaPublicState(rawState), [rawState]);
  const ownerId = session?.user?.ownerId;
  const activeSeason =
    rawCatalog && resolveUfaSigningSeason(rawCatalog.seasons, now);
  const catalog = useMemo(() => {
    if (!rawCatalog || rawState === undefined) return undefined;
    const { players, nhlStats, seasons, contracts } = rawCatalog;
    const latestNhlStatsByPlayer = indexLatestUfaNhlStats(
      nhlStats,
      seasons,
      activeSeason?.year,
    );
    return {
      latestNhlStatsByPlayer,
      candidates: buildUfaCatalogCandidates({
        players,
        signingSeason: activeSeason ?? null,
        seasons,
        contracts,
        ownerId,
        groups: state.groups,
        offers: state.offers,
      }),
    };
  }, [rawCatalog, rawState, activeSeason, ownerId, state]);
  const data = useMemo(() => {
    if (!rawCatalog || !catalog) return undefined;
    const { franchises, teams, seasons, nhlTeams } = rawCatalog;
    const { latestNhlStatsByPlayer } = catalog;
    const orderedSeasons = orderContractSeasons(seasons);
    const signingIndex = orderedSeasons.findIndex(
      (season) => season.id === activeSeason?.id,
    );
    const window = getUfaWindow(
      activeSeason ?? null,
      new Date(now),
      signingIndex >= 0 ? (orderedSeasons[signingIndex + 1] ?? null) : null,
    );
    const { ownerFranchise, ownerTeam, isSignedInOwner } =
      resolveUfaViewerContext({
        ownerId,
        signingSeasonId: activeSeason?.id,
        franchises,
        teams,
      });
    const openGroups = state.groups.filter((group) => group.status === "open");
    const groupByPlayer = keyBy(openGroups, (group) => group.playerId);
    const groupById = keyBy(state.groups, (group) => group._id);
    const offersByGroup = groupByKey(state.offers, (offer) => offer.groupId);
    const rankedFreeAgents = catalog.candidates.map(
      ({ player, salary, affordableTerms, nextContractExpiryStatus }) => {
        const nhlTeam = findNhlTeamByAbbreviation(nhlTeams, player.nhlTeam);
        const group = groupByPlayer.get(String(player.id));
        const mine =
          group && offersByGroup.get(group._id)?.find((offer) => offer.isMine);
        return {
          id: String(player.id),
          fullName: player.fullName,
          nhlTeam: String(player.nhlTeam ?? ""),
          nhlTeamLogoUrl: nhlTeam?.logoUrl ?? null,
          positions: Array.isArray(player.nhlPos)
            ? player.nhlPos.map(String)
            : [],
          displayPositions: displayPositions(player),
          positionGroup: String(player.posGroup),
          salary,
          nextContractExpiryStatus,
          seasonRating: Number(player.seasonRating ?? 0),
          currentRank: Number(player.currentRk),
          currentRating: Number(player.currentRating ?? 0),
          stats: latestNhlStatsByPlayer.get(String(player.id)) ?? null,
          affordableTerms,
          existingOffer: mine
            ? { years: mine.contractLength, status: mine.status }
            : null,
          canOffer: Boolean(
            window.isOpen &&
              isSignedInOwner &&
              !mine &&
              (!group || group.deadlineAt > now) &&
              affordableTerms.length > 0,
          ),
          disabledReason: !window.isOpen
            ? "Summer Free Agency is closed."
            : mine
              ? "Binding offer submitted."
              : group && group.deadlineAt <= now
                ? "Offer resolution pending."
                : !ownerId
                  ? "Sign in with a linked owner account."
                  : !ownerFranchise || !ownerTeam
                    ? "Your account is not linked to an active franchise."
                    : affordableTerms.length === 0
                      ? "Your franchise does not have enough available cap space."
                      : null,
        };
      },
    );
    const freeAgents: UfaFreeAgentView[] =
      mode === "home" && isSignedInOwner
        ? selectAffordableUfas(rankedFreeAgents)
        : rankedFreeAgents;
    const playerById = keyBy(rankedFreeAgents, (player) => player.id);
    const franchiseById = keyBy(franchises, (franchise) =>
      String(franchise.id),
    );
    const odds = state.oddsByGroup;
    const offerGroups: UfaOfferGroupView[] = openGroups.map((group) => ({
      id: String(group.id),
      deadlineAt: group.deadlineAt,
      player: playerById.get(String(group.playerId)),
      offers: (offersByGroup.get(group._id) ?? []).map((offer) => {
        const franchise = franchiseById.get(String(offer.franchiseId));
        return {
          id: String(offer.id),
          franchiseName: franchise?.name ?? "Unknown franchise",
          franchiseLogoUrl: franchise?.logoUrl ?? null,
          years: offer.contractLength,
          salary: offer.salary,
          probability:
            odds[String(group.id)]?.find(
              (entry) => entry.offerId === String(offer.id),
            )?.probability ?? 0,
        };
      }),
    }));
    const pendingOffers = state.offers.flatMap((offer) => {
      if (!offer.isMine || offer.status !== "pending") return [];
      const group = groupById.get(offer.groupId);
      const player = group ? playerById.get(String(group.playerId)) : undefined;
      return group && player
        ? [
            {
              id: offer.id,
              playerId: String(group.playerId),
              playerName: player.fullName,
              seasonId: String(group.seasonId),
              contractLength: offer.contractLength,
              salary: offer.salary,
              deadlineAt: group.deadlineAt,
              groupStatus: group.status,
            },
          ]
        : [];
    });
    return {
      statSeasons: ufaStatSeasons(
        seasons,
        latestNhlStatsByPlayer.values().next().value?.seasonId,
      ),
      window: {
        isOpen: window.isOpen,
        signingEndDate: activeSeason?.signingEndDate ?? null,
        contractSeasonName: orderedSeasons[signingIndex + 1]?.name ?? null,
        reason: window.isOpen
          ? null
          : "UFA offers open after the final signing period and close when the draft starts.",
      },
      freeAgents,
      topFreeAgents: freeAgents.slice(0, 15),
      offerGroups,
      pendingOffers,
      franchises,
      viewer: {
        isSignedInOwner,
      },
    };
  }, [mode, now, rawCatalog, catalog, activeSeason, ownerId, state]);

  return {
    data,
    isLoading: enabled && data === undefined,
  };
}

export function useSubmitUfaOffer(options?: UseSubmitUfaOfferOptions) {
  const mutation = useUfaOfferMutation();
  return {
    ...mutation,
    mutate: (args: { playerId: string; contractLength: 1 | 2 | 3 }) =>
      mutation.mutate(args, {
        onSuccess: options?.onSuccess,
        onError: (error) => options?.onError?.(error.message),
      }),
  };
}

export function useUfaMarketStats(
  players: UfaFreeAgentView[],
  seasons: readonly { id: string }[],
) {
  const [selection, setSelection] = useState("");
  const latest = seasons[0]?.id;
  const seasonId = seasons.find((s) => s.id === selection)?.id ?? latest;
  const historicalId = seasonId === latest ? undefined : seasonId;
  const { data, isLoading } = useSeasonNhlStats(historicalId);
  const rows = useMemo(() => {
    if (!historicalId) return players;
    const byPlayer = new Map(data.map((row) => [String(row.playerId), row]));
    return players.map((player) => ({
      ...player,
      stats: byPlayer.get(player.id) ?? null,
    }));
  }, [data, historicalId, players]);
  return {
    rows,
    isLoading,
    seasonId,
    selectSeason: (id: string) => setSelection(id === latest ? "" : id),
  };
}
