import type { HockeyRatings } from "../types/hockey-ratings";
import type {
  PowerProfile,
  PublishedPower,
  TeamPowerInput,
} from "../types/team-power";
import {
  POWER_PROFILE,
  powerGrade,
  projectTeamPower,
} from "../utils/domain/team-power";
import { buildOwnerRankings } from "../utils/features/owner-rankings";
import { nhlSeasonRating, nhlSeasonValue } from "./fantasy-market";
import { parseHockeyTalentRatings } from "./hockey-talent";
import { keeperBoard, type KeeperSource } from "./keeper-salary";
import { createDayMarket, type DayPools, type PlayedDay } from "./player-day";
import defaultDayPools2027 from "./player-day-reference-2027.json";
import { overallBoard } from "./player-overall";
import {
  periodGrade,
  periodScorer,
  type Observation,
  type Stats,
} from "./player-period";
import { calculateTeamPeriodImpact, type TeamPeriodInput } from "./team-period";
import type { DatabaseRecord } from "./types";

export type RatingKind =
  | "player-day"
  | "player-week"
  | "player-period"
  | "player-career"
  | "nhl-season"
  | "team-day"
  | "team-week"
  | "team-season"
  | "player-overall"
  | "keeper-salary"
  | "team-power"
  | "owner-ladder"
  | "hockey-talent";

export type PlayerDayRatingRequest = {
  kind: "player-day";
  year: number;
  day: PlayedDay;
  pools?: DayPools;
  winWeight?: number;
};

export type PlayerWeekRatingRequest = {
  kind: "player-week";
  year: number;
  row: Stats;
  seasonType?: unknown;
  categories?: string[];
  minimum?: number;
  goalieMinutes?: readonly number[];
};

export type PlayerPeriodRatingRequest = {
  kind: "player-period";
  period: "split" | "total";
  year: number;
  row: Stats;
  seasonType?: unknown;
  categories?: string[];
  minimum?: number;
};

export type PlayerCareerRatingRequest = {
  kind: "player-career";
  period: "split" | "career";
  observation: Observation | null;
  seasonType?: unknown;
};

export type NhlSeasonRatingRequest = {
  kind: "nhl-season";
  year: number;
  row: DatabaseRecord;
  mode?: "positional" | "market";
};

export type TeamDayRatingRequest = {
  kind: "team-day";
} & TeamPeriodInput;

export type TeamWeekRatingRequest = {
  kind: "team-week";
} & TeamPeriodInput;

export type TeamSeasonRatingRequest = {
  kind: "team-season";
} & TeamPeriodInput;

export type PlayerOverallRatingRequest = {
  kind: "player-overall";
  source: KeeperSource;
};

export type KeeperSalaryRatingRequest = {
  kind: "keeper-salary";
  source: KeeperSource;
};

export type TeamPowerRatingRequest = {
  kind: "team-power";
  teams: readonly TeamPowerInput[];
  profile?: PowerProfile;
};

export type OwnerLadderRatingRequest = {
  kind: "owner-ladder";
  params: Parameters<typeof buildOwnerRankings>[0];
};

export type HockeyTalentRatingRequest = {
  kind: "hockey-talent";
  feed: unknown;
};

export type RatingRequest =
  | PlayerDayRatingRequest
  | PlayerWeekRatingRequest
  | PlayerPeriodRatingRequest
  | PlayerCareerRatingRequest
  | NhlSeasonRatingRequest
  | TeamDayRatingRequest
  | TeamWeekRatingRequest
  | TeamSeasonRatingRequest
  | PlayerOverallRatingRequest
  | KeeperSalaryRatingRequest
  | TeamPowerRatingRequest
  | OwnerLadderRatingRequest
  | HockeyTalentRatingRequest;

export type PlayerDayRatingResult = {
  value: number;
  positionalGrade: number;
  grade: number;
};

export type PlayerPeriodRatingResult = {
  observation: Observation | null;
  grade: number | null;
  goalieRelief: boolean;
};

export type NhlSeasonRatingResult = {
  grade: number | null;
  value?: number;
};

export type RatingResultMap = {
  "player-day": PlayerDayRatingResult;
  "player-week": PlayerPeriodRatingResult;
  "player-period": PlayerPeriodRatingResult;
  "player-career": number | null;
  "nhl-season": NhlSeasonRatingResult;
  "team-day": number;
  "team-week": number;
  "team-season": number;
  "player-overall": ReturnType<typeof overallBoard>;
  "keeper-salary": ReturnType<typeof keeperBoard>;
  "team-power": PublishedPower[];
  "owner-ladder": ReturnType<typeof buildOwnerRankings>;
  "hockey-talent": HockeyRatings;
};

const dayMarketCache = new Map<number, ReturnType<typeof createDayMarket>>();
const periodScorerCache = new Map<string, ReturnType<typeof periodScorer>>();

function getDayMarket(year: number) {
  let market = dayMarketCache.get(year);
  if (!market) {
    market = createDayMarket(year);
    dayMarketCache.set(year, market);
  }
  return market;
}

function getPeriodScorer(year: number, categories?: string[], minimum = 2) {
  const key = `${year}:${minimum}:${categories ? categories.join(",") : "*"}`;
  let scorer = periodScorerCache.get(key);
  if (!scorer) {
    scorer = periodScorer(year, categories, minimum);
    periodScorerCache.set(key, scorer);
  }
  return scorer;
}

/**
 * Single intake router for all GSHL rating calculations.
 *
 * Accepts a discriminated `RatingRequest` specifying which rating algorithm to
 * run and its parameters, then delegates to the owning module in
 * `src/lib/ratings/`.
 */
export function calculateRating<T extends RatingRequest>(
  request: T,
): RatingResultMap[T["kind"]] {
  switch (request.kind) {
    case "player-day": {
      const pools =
        request.pools ??
        (request.year === 2027 ? defaultDayPools2027 : undefined);
      if (!pools) {
        throw new Error(
          `Missing calibrated player-day pools for season year ${request.year}`,
        );
      }
      const scorer = getDayMarket(request.year).scorer(
        pools,
        request.winWeight,
      );
      return scorer(request.day) as RatingResultMap[T["kind"]];
    }

    case "player-week": {
      const scorer = getPeriodScorer(
        request.year,
        request.categories,
        request.minimum ?? 2,
      );
      const observation = scorer(request.row, "week", request.goalieMinutes);
      return {
        observation,
        grade: periodGrade(observation, "week", request.seasonType ?? "RS"),
        goalieRelief: Boolean(observation?.goalieRelief),
      } as RatingResultMap[T["kind"]];
    }

    case "player-period": {
      const scorer = getPeriodScorer(
        request.year,
        request.categories,
        request.minimum ?? 2,
      );
      const observation = scorer(request.row, request.period);
      return {
        observation,
        grade: periodGrade(
          observation,
          request.period,
          request.seasonType ?? "RS",
        ),
        goalieRelief: false,
      } as RatingResultMap[T["kind"]];
    }

    case "player-career": {
      return periodGrade(
        request.observation,
        request.period,
        request.seasonType ?? "RS",
      ) as RatingResultMap[T["kind"]];
    }

    case "nhl-season": {
      if (request.mode === "market") {
        const value = nhlSeasonValue(request.row, request.year);
        return {
          grade: nhlSeasonRating(request.row, request.year),
          value,
        } as RatingResultMap[T["kind"]];
      }
      if (
        request.row.posGroup === "G" &&
        !(Number(request.row.TOI) > 0 && Number(request.row.SA) > 0)
      ) {
        return { grade: null } as RatingResultMap[T["kind"]];
      }
      const scorer = getPeriodScorer(request.year);
      const observation = scorer(request.row, "nhl");
      return {
        grade: periodGrade(observation, "nhl"),
      } as RatingResultMap[T["kind"]];
    }

    case "team-day":
      return calculateTeamPeriodImpact(
        "teamDay",
        request,
      ) as RatingResultMap[T["kind"]];

    case "team-week":
      return calculateTeamPeriodImpact(
        "teamWeek",
        request,
      ) as RatingResultMap[T["kind"]];

    case "team-season":
      return calculateTeamPeriodImpact(
        "season",
        request,
      ) as RatingResultMap[T["kind"]];

    case "player-overall":
      return overallBoard(request.source) as RatingResultMap[T["kind"]];

    case "keeper-salary":
      return keeperBoard(request.source) as RatingResultMap[T["kind"]];

    case "team-power":
      return projectTeamPower(
        request.teams,
        request.profile ?? POWER_PROFILE,
      ) as RatingResultMap[T["kind"]];

    case "owner-ladder":
      return buildOwnerRankings(request.params) as RatingResultMap[T["kind"]];

    case "hockey-talent":
      return parseHockeyTalentRatings(
        request.feed,
      ) as RatingResultMap[T["kind"]];
  }
}

export { POWER_PROFILE, powerGrade, projectTeamPower };
