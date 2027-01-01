export type OfficialNhlIdentity = {
  nhlPlayerId: number;
  firstName: string;
  lastName: string;
  birthDate: string;
  position: string;
  teamAbbr?: string | null;
  jerseyNum?: number | null;
  heightInInches?: number | null;
  weightInPounds?: number | null;
  handedness?: string | null;
  country?: string | null;
  sourceUrl: string;
  sourceFetchedAt: number;
  sourceSha256: string;
};

export type NhlIdentityPerson = {
  _id: string;
  nhlApiId?: string | null;
  fullName: string;
  birthday?: unknown;
  posGroup?: unknown;
};
