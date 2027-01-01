export interface UseDraftPickPagesOptions {
  seasonId?: string | null;
  enabled?: boolean;
  limit?: number;
}

export interface UseLeagueActivityWindow {
  end: string;
  days: 1 | 7;
}

export interface UsePlayerSplitsByTeamsOptions {
  enabled?: boolean;
  teamIds?: string[];
}

export interface MetricOptions {
  name: string;
  value: number;
}
