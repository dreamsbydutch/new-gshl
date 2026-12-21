export type GSHLLeadersMode = "players" | "teams";

export type GSHLLeaderStatKey =
  | "P"
  | "G"
  | "A"
  | "PPP"
  | "SOG"
  | "HIT"
  | "BLK"
  | "W"
  | "GA"
  | "GAA"
  | "SV"
  | "SA"
  | "SVP"
  | "Rating";

export interface GSHLPlayerLeaderEntry {
  playerId: string;
  name: string;
  nhlTeam: string;
  gshlTeamName: string | null;
  gshlTeamAbbr: string | null;
  gshlTeamLogoUrl: string | null;
  gp: number;
  value: number;
  formattedValue: string;
}

export interface GSHLTeamLeaderEntry {
  teamId: string;
  ownerId: string | null;
  name: string;
  abbr: string;
  logoUrl: string | null;
  record: string;
  value: number;
  formattedValue: string;
}

export interface GSHLLeaderCategoryBoard<TEntry> {
  stat: GSHLLeaderStatKey;
  label: string;
  group: "skater" | "goalie" | "team";
  entries: TEntry[];
}

export interface GSHLLeadersProps {
  mode: GSHLLeadersMode;
}
