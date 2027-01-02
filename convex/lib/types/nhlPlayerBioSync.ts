export type NhlApiBioRecord = {
  nhlApiId: string;
  teamAbbr: string | null;
  jerseyNum: number | null;
  height: string | null;
  weight: number | null;
  handedness: "L" | "R" | null;
  country: string | null;
  birthDate: string | null;
  onActiveRoster: boolean;
};

export type ExistingPlayerBio = {
  _id: string;
  nhlApiId?: string | null;
  nhlTeam?: string[] | null;
  jerseyNum?: number | string | null;
  height?: string | null;
  weight?: number | string | null;
  handedness?: string | null;
  country?: string | null;
  birthday?: number | string | null;
  age?: number | string | null;
  isActive?: boolean | null;
};

export type NhlRosterApiPlayer = {
  id?: unknown;
  sweaterNumber?: unknown;
  shootsCatches?: unknown;
  heightInInches?: unknown;
  weightInPounds?: unknown;
  birthDate?: unknown;
  birthCountry?: unknown;
};

export type NhlRosterApiResponse = {
  forwards?: NhlRosterApiPlayer[];
  defensemen?: NhlRosterApiPlayer[];
  goalies?: NhlRosterApiPlayer[];
};

export type NhlLandingApiResponse = {
  playerId?: unknown;
  isActive?: unknown;
  currentTeamAbbrev?: unknown;
  sweaterNumber?: unknown;
  shootsCatches?: unknown;
  heightInInches?: unknown;
  weightInPounds?: unknown;
  birthDate?: unknown;
  birthCountry?: unknown;
};
