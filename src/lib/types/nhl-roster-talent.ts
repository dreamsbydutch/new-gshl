export type NhlRosterTalentPosition = "F" | "D" | "G";

export interface NhlRosterTalentPlayer {
  id: string;
  nhlPlayerId: number | null;
  playerName: string;
  position: string;
  /** Hockey Talent now, or Hockey Season for a finished year. */
  rating: number | null;
  status: "qualified" | "research" | "unavailable";
  minutesPerTeamGame?: number;
  membership?: "nhl-roster" | "organization";
  deploymentReasons?: readonly string[];
}

export interface NhlRosterTalentTeam {
  id: string;
  name: string;
  abbr: string;
  roster: readonly NhlRosterTalentPlayer[];
  unallocated?: readonly Pick<NhlRosterTalentPlayer, "id" | "playerName">[];
  populationComplete?: boolean;
  selectionPolicy?: "nhl-first";
}

export interface NhlConditionalRosterTalentTeam
  extends Omit<NhlRosterTalentTeam, "roster"> {
  roster: readonly (NhlRosterTalentPlayer & {
    projectedMinutesPerAppearance?: number | null;
    /** Relative goalie role when available, independent of ability or absence. */
    projectedGoalieRoleWeight?: number | null;
  })[];
}
