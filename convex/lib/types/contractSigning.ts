export type ContractSigningSeason = {
  id: string;
  year: number | string;
};

export type ContractSigningTeam = {
  id: string;
  seasonId: string;
  franchiseId: string;
};

export type ContractSigningPick = {
  id: string;
  seasonId: string;
  gshlTeamId: string | null | undefined;
  round: number | string;
  pick?: number | string | null;
  playerId: string | null | undefined;
  isSigning: boolean;
};

export type ContractSigningAssignment = {
  seasonId: string;
  teamId: string;
  pickId: string;
};
