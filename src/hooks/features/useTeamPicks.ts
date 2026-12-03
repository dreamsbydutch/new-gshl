"use client";

import { useMemo, useState } from "react";
import { useDraftPicks, usePlayersByIds } from "../main";
import type { GSHLTeam, Season } from "@gshl-types";
import { resolveDraftHubSeason } from "@gshl-utils";

import {
  buildDraftPickSeasonOptions,
  buildTeamPickInventory,
} from "@gshl-utils/features/team-draft-pick-list";

export function useTeamPicks(
  team: GSHLTeam,
  teams: GSHLTeam[],
  seasons: Season[],
) {
  const [selection, selectSeason] = useState<string | null>(null);
  const season =
    seasons.find((item) => item.id === selection) ??
    resolveDraftHubSeason(seasons) ??
    seasons.find((item) => item.id === team.seasonId);
  const picks = useDraftPicks({
    seasonId: season?.id,
    enabled: Boolean(season),
  });
  const inventory = useMemo(
    () => buildTeamPickInventory(picks.data, team, teams, season?.id),
    [picks.data, team, teams, season?.id],
  );
  const playerIds = [
    ...inventory.owned,
    ...inventory.outgoing,
    ...inventory.signings,
  ].flatMap(({ pick }) => (pick.playerId ? [pick.playerId] : []));
  const players = usePlayersByIds(playerIds);
  return {
    season,
    selectSeason,
    seasonOptions: buildDraftPickSeasonOptions(seasons),
    inventory,
    playerById: new Map(players.data.map((player) => [player.id, player])),
    isLoading: picks.isLoading || players.isLoading,
  };
}
