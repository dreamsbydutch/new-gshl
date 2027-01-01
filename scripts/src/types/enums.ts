// Enums and constants used throughout the application

export enum RosterPosition {
  BN = "BN",
  IR = "IR",
  IRplus = "IRplus",
  LW = "LW",
  C = "C",
  RW = "RW",
  D = "D",
  G = "G",
  Util = "Util",
}

export enum ResignableStatus {
  DRAFT = "DRAFT",
  RFA = "RFA",
  UFA = "UFA",
}

export enum PositionGroup {
  F = "F",
  D = "D",
  G = "G",
  TEAM = "TEAM", // Team-level stats (not individual player)
}

export enum SeasonType {
  REGULAR_SEASON = "RS",
  PLAYOFFS = "PO",
  LOSERS_TOURNAMENT = "LT",
}

export enum MatchupType {
  CONFERENCE = "CC",
  NON_CONFERENCE = "NC",
  QUARTER_FINAL = "QF",
  SEMI_FINAL = "SF",
  FINAL = "F",
  LOSERS_TOURNAMENT = "LT",
}
