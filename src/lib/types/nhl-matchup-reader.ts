import type { GSHLTeam, Player } from "./index";
import type { buildNHLMatchupPlayers } from "../utils/features/nhl-matchup";

export type RosterPlayer = Parameters<
  typeof buildNHLMatchupPlayers
>[0]["players"][number];
export type RosterDay = Parameters<
  typeof buildNHLMatchupPlayers
>[0]["days"][number];
export type RosterTeam = Parameters<
  typeof buildNHLMatchupPlayers
>[0]["teams"][number] &
  Pick<GSHLTeam, "ownerId">;

export interface NHLMatchupReader {
  seasons(endingYear: number): Promise<{ id: string; categories?: string[] }[]>;
  teams(seasonId: string): Promise<RosterTeam[]>;
  datePage(
    seasonId: string,
    date: string,
    cursor: string | null,
  ): Promise<{
    items: RosterDay[];
    nextCursor: string | null;
    hasMore: boolean;
  }>;
  playersByIds(ids: string[]): Promise<RosterPlayer[]>;
  playersByOwner(
    ownerId: string,
  ): Promise<(RosterPlayer & Pick<Player, "ownerId">)[]>;
}
