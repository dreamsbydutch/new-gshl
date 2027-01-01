import type { NHLStandings } from "./nhl";
import type { PowerRankingEntry, PowerRankingsViewModel } from "./index";
import type { buildPowerRankingJourney } from "../utils/features/power-rankings";

export interface NHLPlayoffResultsProps {
  data: NHLStandings;
}

export interface RankMovementProps {
  entry: PowerRankingEntry;
}

export interface RatingValueProps {
  value?: number | null;
  change?: number | null;
}

export interface StandingsTeamLogoProps {
  entry: PowerRankingEntry;
}

export interface PowerRankingsJourneyProps {
  rankings: PowerRankingsViewModel;
}

export interface StandingsPowerMiniChartProps {
  journey: ReturnType<typeof buildPowerRankingJourney>;
  teamId: string;
}
