import {
  buildCategoryResults,
  isMatchupDetailsComplete,
  resolveMatchupCategories,
  resolveMatchupScore,
} from "../../src/lib/utils/features/matchup-details";
import { matchupRatings } from "../../src/lib/utils/domain/matchup-rating";
import { projectMatchupTeamWeekStats } from "./matchupProjection";
import { projectMatchupOutcome } from "./publicProjection";

type WeeklyScheduleMatchupSource = {
  _id: string;
  homeTeamId: string;
  awayTeamId: string;
  gameType: string;
  homeRank?: number | null;
  awayRank?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  homeWin?: boolean | null;
  awayWin?: boolean | null;
  tie?: boolean | null;
  isComplete?: boolean | null;
  rating?: number | null;
  previewRating?: number | null;
  performanceRating?: number | null;
  ratingPre?: string | number | null;
  ratingRealized?: string | number | null;
};

type WeeklyScheduleTeamSource = {
  _id: string;
};

type WeeklyScheduleFranchiseSource = {
  name: string;
  logoUrl?: string | null;
};

type WeeklyScheduleConferenceSource = {
  abbr: string;
};

/** Sorts weekly matchups by display priority and removes non-rendered fields. */
export function projectWeeklyScheduleMatchups(
  rows: readonly WeeklyScheduleMatchupSource[],
  live?: {
    isInProgress: boolean;
    categories: string[];
    teamStats: ReadonlyMap<
      string,
      Parameters<typeof projectMatchupTeamWeekStats>[0]
    >;
  },
) {
  return [...rows]
    .sort(
      (left, right) =>
        (matchupRatings(right).rating ?? 0) -
        (matchupRatings(left).rating ?? 0),
    )
    .map((row) => {
      const outcome = projectMatchupOutcome(row);
      let homeScore = row.homeScore ?? null;
      let awayScore = row.awayScore ?? null;
      if (live?.isInProgress && !row.isComplete) {
        const home = live.teamStats.get(row.homeTeamId);
        const away = live.teamStats.get(row.awayTeamId);
        const categories =
          home && away
            ? buildCategoryResults(
                projectMatchupTeamWeekStats(home),
                projectMatchupTeamWeekStats(away),
                resolveMatchupCategories(live.categories),
              )
            : [];
        const score = resolveMatchupScore(
          { ...row, isComplete: row.isComplete ?? false },
          categories,
        );
        homeScore = score.home;
        awayScore = score.away;
      }
      return {
        id: row._id,
        homeTeamId: row.homeTeamId,
        awayTeamId: row.awayTeamId,
        gameType: row.gameType,
        homeRank: row.homeRank ?? null,
        awayRank: row.awayRank ?? null,
        homeScore,
        awayScore,
        homeWin: outcome.homeWin,
        awayWin: outcome.awayWin,
        isComplete: isMatchupDetailsComplete(
          { ...row, isComplete: row.isComplete ?? false },
          null,
        ),
      };
    });
}

/** Builds the public team fragment needed by a weekly schedule row. */
export function projectWeeklyScheduleTeam(
  team: WeeklyScheduleTeamSource,
  franchise: WeeklyScheduleFranchiseSource | null,
  conference: WeeklyScheduleConferenceSource | null,
) {
  return {
    id: team._id,
    name: franchise?.name ?? null,
    logoUrl: franchise?.logoUrl ?? null,
    confAbbr: conference?.abbr ?? null,
  };
}
