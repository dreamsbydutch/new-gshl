export type NhlBioSyncSummary = {
  apply: boolean;
  teamsFetched: number;
  rosterPlayersFetched: number;
  fallbackCandidatesChecked: number;
  fallbackBiosFetched: number;
  matched: number;
  updated: number;
  unchanged: number;
  unmatched: number;
  ambiguous: number;
  sampleUpdates: Array<{
    playerId: string;
    fullName: string;
    fields: string[];
  }>;
};
