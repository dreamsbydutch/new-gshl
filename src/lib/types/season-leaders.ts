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

export interface GSHLLeadersProps {
  mode: GSHLLeadersMode;
}
