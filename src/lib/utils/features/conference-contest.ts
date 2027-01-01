import { formatRecord } from "../core/format";
import { hasFinalScores } from "../domain/matchup-rating";
import type {
  ConferenceContestAwardSummary,
  ConferenceContestBrowserCounts,
  ConferenceContestBrowserOverall,
  ConferenceContestBrowserSeason,
  ConferenceContestBrowserView,
  ConferenceContestConferenceInfo,
  ConferenceContestOverallViewModel,
  ConferenceContestRating,
  ConferenceContestRatingComponents,
  ConferenceContestRecord,
  ConferenceContestSeasonViewModel,
  ConferenceContestWinner,
  AwardsList as AwardsListType,
  GSHLTeam,
  Matchup,
  Season,
  TeamAward,
} from "@gshl-types";
import { AwardsList, MatchupType } from "../domain/constants";
import {
  findCurrentSeason,
  findMostRecentSeason,
  isSeasonPickable,
} from "../domain/season";
import { AWARD_CATALOG, getTeamAwardTeam } from "@gshl-lib/config/awards";
import { isPlayoffMatchupType } from "@gshl-utils/domain/matchup";

export type {
  ConferenceContestConferenceInfo,
  ConferenceContestOverallViewModel,
  ConferenceContestRecord,
  ConferenceContestSeasonViewModel,
} from "@gshl-types";

type TeamLike = GSHLTeam | Partial<GSHLTeam> | null | undefined;
type IdLike = string | number | null | undefined;
type ScoreLike = string | number | null | undefined;
type BooleanLike = string | number | boolean | null | undefined;

export const CONFERENCE_RATING_WEIGHTS = {
  headToHead: 0.35,
  playoffs: 0.3,
  cups: 0.2,
  awards: 0.15,
} as const;

export const CONFERENCE_PLAYOFF_WEIGHTS = {
  wins: 0.5,
  finals: 0.3,
  qualifiers: 0.2,
} as const;

export const CONFERENCE_RECENCY_RETENTION = 0.85;

const EMPTY_RECORD: ConferenceContestRecord = { wins: 0, losses: 0, ties: 0 };
const EXCLUDED_AWARDS = new Set<AwardsListType>([
  AwardsList.GSHL_CUP,
  AwardsList.SUNVIEW,
  AwardsList.HICKORY,
  AwardsList.FIRST_AS,
  AwardsList.SECOND_AS,
  AwardsList.PLAYOFF_AS,
]);

/**
 * Returns the seasons that can be shown by the conference comparison page.
 * The current season is preferred as the newest season; otherwise an active
 * upcoming season or the most recently started season is preferred.
 * Seasons available in the shared season selector are included, even before
 * their first game.
 *
 * @param seasons - The seasons to filter and order.
 * @param referenceDate - The date used to determine season visibility.
 * @returns The visible seasons with the default season first.
 */
export const getConferenceContestVisibleSeasons = (
  seasons: Season[],
  referenceDate: Date = new Date(),
): Season[] => {
  const currentSeason = findCurrentSeason(seasons, referenceDate);
  const defaultSeason =
    currentSeason ??
    [...seasons]
      .filter(
        (season) => season.isActive && isSeasonPickable(season, referenceDate),
      )
      .sort((left, right) => right.year - left.year)[0] ??
    findMostRecentSeason(seasons, referenceDate);
  const defaultSeasonId = normalizeId(defaultSeason?.id);

  return [...seasons]
    .filter((season) => isSeasonPickable(season, referenceDate))
    .sort((left, right) => {
      const leftIsDefault = normalizeId(left.id) === defaultSeasonId;
      const rightIsDefault = normalizeId(right.id) === defaultSeasonId;
      if (leftIsDefault !== rightIsDefault) return leftIsDefault ? -1 : 1;
      return right.year - left.year;
    });
};

export const isGshlTeam = (team: TeamLike): team is GSHLTeam => {
  if (!team || typeof team !== "object") return false;
  return "id" in team && "seasonId" in team && "confId" in team;
};

const normalizeId = (value: IdLike): string | null => {
  if (value == null) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim();
  return normalized.length ? normalized : null;
};

const normalizeScore = (score: ScoreLike): number | null => {
  if (score == null) return null;
  const parsed = typeof score === "number" ? score : Number(score);
  return Number.isFinite(parsed) ? parsed : null;
};

const normalizeBoolean = (value: BooleanLike): boolean | null => {
  if (value == null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number")
    return value === 1 ? true : value === 0 ? false : null;
  const normalized = value.trim().toLowerCase();
  if (["true", "t", "yes", "y", "1"].includes(normalized)) return true;
  if (["false", "f", "no", "n", "0"].includes(normalized)) return false;
  return null;
};

const getMatchupWinner = (
  matchup: Pick<
    Matchup,
    "gameType" | "homeWin" | "awayWin" | "tie" | "homeScore" | "awayScore"
  >,
): ConferenceContestWinner => {
  const homeScore = normalizeScore(matchup.homeScore);
  const awayScore = normalizeScore(matchup.awayScore);
  if (homeScore != null && awayScore != null) {
    return homeScore >= awayScore ? "home" : "away";
  }
  if (normalizeBoolean(matchup.tie) === true) return "home";
  if (normalizeBoolean(matchup.homeWin) === true) return "home";
  if (normalizeBoolean(matchup.awayWin) === true) return "away";
  return "unknown";
};

const emptyRecordMap = (conferenceIds: string[]) =>
  Object.fromEntries(
    conferenceIds.map((id) => [id, { ...EMPTY_RECORD }]),
  ) as Record<string, ConferenceContestRecord>;

const applyResultToRecord = (
  matchup: Pick<
    Matchup,
    "gameType" | "homeWin" | "awayWin" | "tie" | "homeScore" | "awayScore"
  >,
  homeConfId: string,
  awayConfId: string,
  records: Record<string, ConferenceContestRecord>,
) => {
  records[homeConfId] ??= { ...EMPTY_RECORD };
  records[awayConfId] ??= { ...EMPTY_RECORD };
  const home = records[homeConfId];
  const away = records[awayConfId];
  if (!home || !away) return;
  const winner = getMatchupWinner(matchup);
  if (winner === "home") {
    home.wins += 1;
    away.losses += 1;
  } else if (winner === "away") {
    away.wins += 1;
    home.losses += 1;
  } else if (winner === "tie") {
    home.ties += 1;
    away.ties += 1;
  }
};

export const getSeasonConferences = (
  seasonId: string,
  gshlTeams: GSHLTeam[],
): ConferenceContestConferenceInfo[] => {
  const conferences = new Map<string, ConferenceContestConferenceInfo>();
  for (const team of gshlTeams) {
    if (normalizeId(team.seasonId) !== normalizeId(seasonId)) continue;
    const id = normalizeId(team.confId);
    if (!id || conferences.has(id)) continue;
    conferences.set(id, {
      id,
      name: team.confName ?? id,
      abbr: team.confAbbr,
      logoUrl: team.confLogoUrl,
    });
  }
  return [...conferences.values()].sort((a, b) => a.name.localeCompare(b.name));
};

export const getAllConferences = (
  gshlTeams: GSHLTeam[],
): ConferenceContestConferenceInfo[] => {
  const conferences = new Map<string, ConferenceContestConferenceInfo>();
  for (const team of gshlTeams) {
    const id = normalizeId(team.confId);
    if (!id || conferences.has(id)) continue;
    conferences.set(id, {
      id,
      name: team.confName ?? id,
      abbr: team.confAbbr,
      logoUrl: team.confLogoUrl,
    });
  }
  return [...conferences.values()].sort((a, b) => a.name.localeCompare(b.name));
};

const evidenceShare = (left: number, right: number) => {
  const total = left + right;
  return total > 0 ? (left / total) * 100 : 50;
};

const recordEvidence = (record?: ConferenceContestRecord) =>
  (record?.wins ?? 0) + (record?.ties ?? 0) * 0.5;

const awardWeight = (award: AwardsListType) =>
  award === AwardsList.JACK_ADAMS || award === AwardsList.GM_OF_THE_YEAR
    ? 3
    : 1;

const teamForAward = (
  award: TeamAward,
  teamsById: ReadonlyMap<string, GSHLTeam>,
) => getTeamAwardTeam(award, [...teamsById.values()]);

const buildAwardSummary = (
  conferenceIds: string[],
  seasonAwards: TeamAward[],
  teamsById: Map<string, GSHLTeam>,
): ConferenceContestAwardSummary => {
  const awardsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, []]),
  ) as Record<string, TeamAward[]>;
  const coachAwardsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, []]),
  ) as Record<string, TeamAward[]>;
  const gmAwardsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, []]),
  ) as Record<string, TeamAward[]>;
  const awardPointsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, 0]),
  ) as Record<string, number>;

  for (const award of seasonAwards) {
    if (EXCLUDED_AWARDS.has(award.award)) continue;
    const conferenceId = normalizeId(teamForAward(award, teamsById)?.confId);
    if (!conferenceId || !awardsByConferenceId[conferenceId]) continue;
    awardsByConferenceId[conferenceId].push(award);
    awardPointsByConferenceId[conferenceId] =
      (awardPointsByConferenceId[conferenceId] ?? 0) + awardWeight(award.award);
    if (award.award === AwardsList.JACK_ADAMS) {
      coachAwardsByConferenceId[conferenceId]?.push(award);
    }
    if (award.award === AwardsList.GM_OF_THE_YEAR) {
      gmAwardsByConferenceId[conferenceId]?.push(award);
    }
  }

  return {
    awardsByConferenceId,
    awardPointsByConferenceId,
    coachAwardsByConferenceId,
    gmAwardsByConferenceId,
  };
};

const buildSeasonRating = (
  leftId: string,
  rightId: string,
  headToHead: Record<string, ConferenceContestRecord>,
  playoffs: Record<string, ConferenceContestRecord>,
  finalists: Record<string, GSHLTeam[]>,
  qualifiers: Record<string, GSHLTeam[]>,
  champions: Record<string, GSHLTeam[]>,
  awardPoints: Record<string, number>,
): ConferenceContestRating => {
  const headToHeadLeft = evidenceShare(
    recordEvidence(headToHead[leftId]),
    recordEvidence(headToHead[rightId]),
  );
  const playoffWinsLeft = evidenceShare(
    recordEvidence(playoffs[leftId]),
    recordEvidence(playoffs[rightId]),
  );
  const finalistsLeft = evidenceShare(
    finalists[leftId]?.length ?? 0,
    finalists[rightId]?.length ?? 0,
  );
  const qualifiersLeft = evidenceShare(
    qualifiers[leftId]?.length ?? 0,
    qualifiers[rightId]?.length ?? 0,
  );
  const playoffLeft =
    playoffWinsLeft * CONFERENCE_PLAYOFF_WEIGHTS.wins +
    finalistsLeft * CONFERENCE_PLAYOFF_WEIGHTS.finals +
    qualifiersLeft * CONFERENCE_PLAYOFF_WEIGHTS.qualifiers;
  const cupsLeft = evidenceShare(
    champions[leftId]?.length ?? 0,
    champions[rightId]?.length ?? 0,
  );
  const awardsLeft = evidenceShare(
    awardPoints[leftId] ?? 0,
    awardPoints[rightId] ?? 0,
  );
  const leftComponents: ConferenceContestRatingComponents = {
    headToHead: headToHeadLeft,
    playoffs: playoffLeft,
    cups: cupsLeft,
    awards: awardsLeft,
  };
  const rightComponents: ConferenceContestRatingComponents = {
    headToHead: 100 - headToHeadLeft,
    playoffs: 100 - playoffLeft,
    cups: 100 - cupsLeft,
    awards: 100 - awardsLeft,
  };
  const total = (components: ConferenceContestRatingComponents) =>
    components.headToHead * CONFERENCE_RATING_WEIGHTS.headToHead +
    components.playoffs * CONFERENCE_RATING_WEIGHTS.playoffs +
    components.cups * CONFERENCE_RATING_WEIGHTS.cups +
    components.awards * CONFERENCE_RATING_WEIGHTS.awards;
  const leftRating = total(leftComponents);
  return {
    ratingByConferenceId: { [leftId]: leftRating, [rightId]: 100 - leftRating },
    componentsByConferenceId: {
      [leftId]: leftComponents,
      [rightId]: rightComponents,
    },
  };
};

export const buildConferenceContestSeasonViewModel = (params: {
  season: Season;
  matchups: Matchup[];
  gshlTeams: GSHLTeam[];
  teamAwards?: TeamAward[];
  fallbackConferences?: ConferenceContestConferenceInfo[];
}): ConferenceContestSeasonViewModel | null => {
  const {
    season,
    matchups,
    gshlTeams,
    teamAwards = [],
    fallbackConferences = [],
  } = params;
  const seasonId = normalizeId(season.id);
  if (!seasonId) return null;
  const seasonConferences = getSeasonConferences(seasonId, gshlTeams);
  const conferences =
    seasonConferences.length >= 2
      ? seasonConferences
      : [
          ...seasonConferences,
          ...fallbackConferences.filter(
            (conference) =>
              !seasonConferences.some(
                (existing) => existing.id === conference.id,
              ),
          ),
        ].sort((left, right) => left.name.localeCompare(right.name));
  const leftConference = conferences[0];
  const rightConference = conferences[1];
  if (!leftConference || !rightConference) return null;
  const conferenceIds = [leftConference.id, rightConference.id];
  const seasonTeams = gshlTeams.filter(
    (team) => normalizeId(team.seasonId) === seasonId,
  );
  const teamsById = new Map(seasonTeams.map((team) => [String(team.id), team]));
  const schedule = matchups.filter((m) => normalizeId(m.seasonId) === seasonId);
  const regular = schedule.filter(
    (m) =>
      m.gameType === MatchupType.CONFERENCE ||
      m.gameType === MatchupType.NON_CONFERENCE,
  );
  const completeMatchups = schedule.filter(hasFinalScores);
  const regularSeasonProgress = regular.length
    ? regular.filter(hasFinalScores).length / regular.length
    : completeMatchups.length
      ? 1
      : 0;
  const getTeam = (id: IdLike) => {
    const normalized = normalizeId(id);
    return normalized ? teamsById.get(normalized) : undefined;
  };
  const getConferencePair = (matchup: Matchup) =>
    [
      normalizeId(getTeam(matchup.homeTeamId)?.confId),
      normalizeId(getTeam(matchup.awayTeamId)?.confId),
    ] as const;

  const seasonRecordByConferenceId = emptyRecordMap(conferenceIds);
  const playoffRecordByConferenceId = emptyRecordMap(conferenceIds);
  const headToHeadRecordByConferenceId = emptyRecordMap(conferenceIds);
  const playoffTeamIds = Object.fromEntries(
    conferenceIds.map((id) => [id, new Set<string>()]),
  ) as Record<string, Set<string>>;
  let finalMatchup: Matchup | undefined;

  for (const matchup of completeMatchups) {
    const [homeConferenceId, awayConferenceId] = getConferencePair(matchup);
    if (!homeConferenceId || !awayConferenceId) continue;
    if (
      matchup.gameType === MatchupType.CONFERENCE ||
      matchup.gameType === MatchupType.NON_CONFERENCE
    ) {
      applyResultToRecord(
        matchup,
        homeConferenceId,
        awayConferenceId,
        seasonRecordByConferenceId,
      );
    }
    if (isPlayoffMatchupType(matchup.gameType)) {
      applyResultToRecord(
        matchup,
        homeConferenceId,
        awayConferenceId,
        playoffRecordByConferenceId,
      );
    }
    if (
      matchup.gameType === MatchupType.NON_CONFERENCE &&
      homeConferenceId !== awayConferenceId
    ) {
      applyResultToRecord(
        matchup,
        homeConferenceId,
        awayConferenceId,
        headToHeadRecordByConferenceId,
      );
    }
    if (matchup.gameType === MatchupType.QUARTER_FINAL) {
      playoffTeamIds[homeConferenceId]?.add(String(matchup.homeTeamId));
      playoffTeamIds[awayConferenceId]?.add(String(matchup.awayTeamId));
    }
    if (matchup.gameType === MatchupType.FINAL) finalMatchup = matchup;
  }

  const playoffTeamsByConferenceId = Object.fromEntries(
    conferenceIds.map((conferenceId) => [
      conferenceId,
      [...(playoffTeamIds[conferenceId] ?? [])]
        .map((id) => teamsById.get(id))
        .filter((team): team is GSHLTeam => Boolean(team)),
    ]),
  ) as Record<string, GSHLTeam[]>;
  const finalsTeamsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, []]),
  ) as Record<string, GSHLTeam[]>;
  const championTeamsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [id, []]),
  ) as Record<string, GSHLTeam[]>;

  if (finalMatchup) {
    const homeTeam = getTeam(finalMatchup.homeTeamId);
    const awayTeam = getTeam(finalMatchup.awayTeamId);
    if (homeTeam?.confId)
      finalsTeamsByConferenceId[String(homeTeam.confId)]?.push(homeTeam);
    if (awayTeam?.confId)
      finalsTeamsByConferenceId[String(awayTeam.confId)]?.push(awayTeam);
    const winner = getMatchupWinner(finalMatchup);
    const champion =
      winner === "home" ? homeTeam : winner === "away" ? awayTeam : undefined;
    if (champion?.confId)
      championTeamsByConferenceId[String(champion.confId)]?.push(champion);
  }

  const seasonAwards = teamAwards.filter(
    (award) => normalizeId(award.seasonId) === seasonId,
  );
  const cupAwards = seasonAwards.filter(
    (award) => award.award === AwardsList.GSHL_CUP,
  );
  if (cupAwards.length > 0) {
    for (const id of conferenceIds) championTeamsByConferenceId[id] = [];
    for (const award of cupAwards) {
      const team = teamForAward(award, teamsById);
      if (team?.confId)
        championTeamsByConferenceId[String(team.confId)]?.push(team);
    }
  }

  const awardSummary = buildAwardSummary(
    conferenceIds,
    seasonAwards,
    teamsById,
  );
  const rating = buildSeasonRating(
    leftConference.id,
    rightConference.id,
    headToHeadRecordByConferenceId,
    playoffRecordByConferenceId,
    finalsTeamsByConferenceId,
    playoffTeamsByConferenceId,
    championTeamsByConferenceId,
    awardSummary.awardPointsByConferenceId,
  );

  return {
    seasonId,
    seasonName: season.name,
    seasonYear: season.year,
    isActive: season.isActive,
    regularSeasonProgress,
    leftConference,
    rightConference,
    championTeamsByConferenceId,
    finalsTeamsByConferenceId,
    playoffTeamsByConferenceId,
    seasonRecordByConferenceId,
    playoffRecordByConferenceId,
    headToHeadRecordByConferenceId,
    ...awardSummary,
    ...rating,
  };
};

export const buildConferenceContestSeasonViewModels = (params: {
  seasons: Season[];
  matchups: Matchup[];
  gshlTeams: GSHLTeam[];
  teamAwards?: TeamAward[];
  fallbackConferences?: ConferenceContestConferenceInfo[];
  referenceDate?: Date;
}): ConferenceContestSeasonViewModel[] =>
  getConferenceContestVisibleSeasons(params.seasons, params.referenceDate)
    .map((season) =>
      buildConferenceContestSeasonViewModel({ ...params, season }),
    )
    .filter((season): season is ConferenceContestSeasonViewModel =>
      Boolean(season),
    );

const combineRecords = (
  conferenceIds: string[],
  seasons: ConferenceContestSeasonViewModel[],
  field:
    | "seasonRecordByConferenceId"
    | "playoffRecordByConferenceId"
    | "headToHeadRecordByConferenceId",
) => {
  const result = emptyRecordMap(conferenceIds);
  for (const season of seasons) {
    for (const id of conferenceIds) {
      const source = season[field][id];
      const target = result[id];
      if (!source || !target) continue;
      target.wins += source.wins;
      target.losses += source.losses;
      target.ties += source.ties;
    }
  }
  return result;
};

type RatingSummary = Pick<
  ConferenceContestBrowserSeason,
  | "leftConference"
  | "rightConference"
  | "ratingByConferenceId"
  | "regularSeasonProgress"
  | "seasonYear"
>;

/** Ignore unopened schedules and scale partial regular seasons by games played. */
function seasonWeights(seasons: readonly RatingSummary[], retention: number) {
  // Older browser projections lack progress and represent full seasons.
  const progress = (season: RatingSummary) => season.regularSeasonProgress ?? 1;
  const order = new Map(
    [...seasons]
      .filter((s) => progress(s) > 0)
      .sort((a, b) => b.seasonYear - a.seasonYear)
      .map((s, i) => [s.seasonYear, i]),
  );
  const raw = seasons.map(
    (s) => progress(s) * retention ** (order.get(s.seasonYear) ?? 0),
  );
  return { raw, total: raw.reduce((sum, w) => sum + w, 0) };
}
function weightedRating(
  seasons: readonly RatingSummary[],
  left: string,
  weights: ReturnType<typeof seasonWeights>,
) {
  return weights.total
    ? seasons.reduce(
        (sum, s, i) =>
          sum + (s.ratingByConferenceId[left] ?? 50) * weights.raw[i]!,
        0,
      ) / weights.total
    : 50;
}
export function conferenceRatingRows(seasons: readonly RatingSummary[]) {
  const left = seasons[0]?.leftConference.id;
  if (!left) return [];
  return [CONFERENCE_RECENCY_RETENTION, 1].flatMap((retention, index) => {
    const weights = seasonWeights(seasons, retention);
    if (!weights.total) return [];
    const rating = Math.round(weightedRating(seasons, left, weights) * 10) / 10;
    return [
      {
        label: index === 0 ? "Current GM Rating" : "All-time GM Rating",
        left: rating,
        right: Math.round((100 - rating) * 10) / 10,
      },
    ];
  });
}

export const aggregateConferenceRatings = (
  seasons: ConferenceContestSeasonViewModel[],
  retention = CONFERENCE_RECENCY_RETENTION,
): {
  currentRating: ConferenceContestRating;
  allTimeRating: ConferenceContestRating;
} | null => {
  const newest = seasons[0];
  if (!newest) return null;
  const leftId = newest.leftConference.id;
  const rightId = newest.rightConference.id;
  const componentKeys: Array<keyof ConferenceContestRatingComponents> = [
    "headToHead",
    "playoffs",
    "cups",
    "awards",
  ];
  const aggregate = (weighted: boolean): ConferenceContestRating => {
    const weights = seasonWeights(seasons, weighted ? retention : 1);
    const weightTotal = weights.total;
    const leftComponents = Object.fromEntries(
      componentKeys.map((key) => [
        key,
        !weightTotal
          ? 50
          : seasons.reduce(
              (sum, season, index) =>
                sum +
                (season.componentsByConferenceId[leftId]?.[key] ?? 50) *
                  (weights.raw[index] ?? 0),
              0,
            ) / weightTotal,
      ]),
    ) as unknown as ConferenceContestRatingComponents;
    const rightComponents = Object.fromEntries(
      componentKeys.map((key) => [key, 100 - leftComponents[key]]),
    ) as unknown as ConferenceContestRatingComponents;
    const leftRating = weightedRating(seasons, leftId, weights);
    return {
      ratingByConferenceId: {
        [leftId]: leftRating,
        [rightId]: 100 - leftRating,
      },
      componentsByConferenceId: {
        [leftId]: leftComponents,
        [rightId]: rightComponents,
      },
    };
  };
  return { currentRating: aggregate(true), allTimeRating: aggregate(false) };
};

export const buildConferenceContestOverallViewModel = (params: {
  seasons: Season[];
  matchups: Matchup[];
  gshlTeams: GSHLTeam[];
  teamAwards?: TeamAward[];
  fallbackConferences?: ConferenceContestConferenceInfo[];
  referenceDate?: Date;
}): ConferenceContestOverallViewModel | null =>
  buildConferenceContestOverallFromSeasonModels(
    buildConferenceContestSeasonViewModels(params),
  );

export const buildConferenceContestOverallFromSeasonModels = (
  seasonModels: ConferenceContestSeasonViewModel[],
): ConferenceContestOverallViewModel | null => {
  const newest = seasonModels[0];
  const ratings = aggregateConferenceRatings(seasonModels);
  if (!newest || !ratings) return null;
  const conferenceIds = [newest.leftConference.id, newest.rightConference.id];
  const mergeArrays = <T>(field: keyof ConferenceContestSeasonViewModel) =>
    Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        seasonModels.flatMap((season) => {
          const value = season[field] as Record<string, T[]>;
          return value[id] ?? [];
        }),
      ]),
    ) as Record<string, T[]>;
  const awardPointsByConferenceId = Object.fromEntries(
    conferenceIds.map((id) => [
      id,
      seasonModels.reduce(
        (sum, season) => sum + (season.awardPointsByConferenceId[id] ?? 0),
        0,
      ),
    ]),
  ) as Record<string, number>;
  return {
    leftConference: newest.leftConference,
    rightConference: newest.rightConference,
    ...ratings,
    trend: [...seasonModels].reverse().map((season) => ({
      seasonId: season.seasonId,
      seasonName: season.seasonName,
      seasonYear: season.seasonYear,
      ratingByConferenceId: season.ratingByConferenceId,
    })),
    championTeamsByConferenceId: mergeArrays<GSHLTeam>(
      "championTeamsByConferenceId",
    ),
    finalsTeamsByConferenceId: mergeArrays<GSHLTeam>(
      "finalsTeamsByConferenceId",
    ),
    playoffTeamsByConferenceId: mergeArrays<GSHLTeam>(
      "playoffTeamsByConferenceId",
    ),
    awardsByConferenceId: mergeArrays<TeamAward>("awardsByConferenceId"),
    coachAwardsByConferenceId: mergeArrays<TeamAward>(
      "coachAwardsByConferenceId",
    ),
    gmAwardsByConferenceId: mergeArrays<TeamAward>("gmAwardsByConferenceId"),
    awardPointsByConferenceId,
    seasonRecordByConferenceId: combineRecords(
      conferenceIds,
      seasonModels,
      "seasonRecordByConferenceId",
    ),
    playoffRecordByConferenceId: combineRecords(
      conferenceIds,
      seasonModels,
      "playoffRecordByConferenceId",
    ),
    headToHeadRecordByConferenceId: combineRecords(
      conferenceIds,
      seasonModels,
      "headToHeadRecordByConferenceId",
    ),
  };
};

type ConferenceContestCountSource = Pick<
  ConferenceContestSeasonViewModel | ConferenceContestOverallViewModel,
  | "headToHeadRecordByConferenceId"
  | "playoffRecordByConferenceId"
  | "playoffTeamsByConferenceId"
  | "finalsTeamsByConferenceId"
  | "championTeamsByConferenceId"
  | "awardsByConferenceId"
>;

const projectConferenceCounts = (
  source: ConferenceContestCountSource,
  conferenceIds: readonly string[],
): ConferenceContestBrowserCounts => {
  const count = (rows: Record<string, readonly unknown[]>, id: string) =>
    rows[id]?.length ?? 0;
  return {
    headToHeadWinsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        source.headToHeadRecordByConferenceId[id]?.wins ?? 0,
      ]),
    ),
    playoffWinsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        source.playoffRecordByConferenceId[id]?.wins ?? 0,
      ]),
    ),
    playoffTeamsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        count(source.playoffTeamsByConferenceId, id),
      ]),
    ),
    finalistsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        count(source.finalsTeamsByConferenceId, id),
      ]),
    ),
    championsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [
        id,
        count(source.championTeamsByConferenceId, id),
      ]),
    ),
    awardsByConferenceId: Object.fromEntries(
      conferenceIds.map((id) => [id, count(source.awardsByConferenceId, id)]),
    ),
  };
};

export function projectConferenceContestBrowserView(params: {
  overall: ConferenceContestOverallViewModel | null;
  seasons: ConferenceContestSeasonViewModel[];
  gshlTeams: readonly GSHLTeam[];
  teamAwards: readonly TeamAward[];
}): ConferenceContestBrowserView {
  const seasons: ConferenceContestBrowserSeason[] = params.seasons.map(
    (season) => {
      const conferenceIds = [
        season.leftConference.id,
        season.rightConference.id,
      ];
      return {
        seasonId: season.seasonId,
        seasonName: season.seasonName,
        seasonYear: season.seasonYear,
        isActive: season.isActive,
        regularSeasonProgress: season.regularSeasonProgress,
        leftConference: season.leftConference,
        rightConference: season.rightConference,
        ratingByConferenceId: season.ratingByConferenceId,
        headToHeadRecordByConferenceId: season.headToHeadRecordByConferenceId,
        gamesPlayedByConferenceId: Object.fromEntries(
          conferenceIds.map((id) => {
            const record = season.headToHeadRecordByConferenceId[id];
            return [
              id,
              (record?.wins ?? 0) + (record?.losses ?? 0) + (record?.ties ?? 0),
            ];
          }),
        ),
        ...projectConferenceCounts(season, conferenceIds),
      };
    },
  );
  const source = params.overall;
  let overall: ConferenceContestBrowserOverall | null = null;
  if (source) {
    const conferenceIds = [source.leftConference.id, source.rightConference.id];
    const count = (rows: Record<string, readonly unknown[]>, id: string) =>
      rows[id]?.length ?? 0;
    overall = {
      leftConference: source.leftConference,
      rightConference: source.rightConference,
      ...projectConferenceCounts(source, conferenceIds),
      trophies: AWARD_CATALOG.map(({ key }) => ({
        award: key,
        winnersByConferenceId: Object.fromEntries(
          conferenceIds.map((id) => {
            const winners = [...params.seasons]
              .sort((a, b) => b.seasonYear - a.seasonYear)
              .flatMap((season) => {
                const teams =
                  key === AwardsList.GSHL_CUP
                    ? (season.championTeamsByConferenceId[id] ?? [])
                    : params.teamAwards
                        .filter(
                          (award) =>
                            String(award.seasonId) === season.seasonId &&
                            award.award === key,
                        )
                        .map((award) =>
                          getTeamAwardTeam(award, params.gshlTeams),
                        )
                        .filter(
                          (team): team is GSHLTeam =>
                            !!team &&
                            String(team.seasonId) === season.seasonId &&
                            String(team.confId) === id,
                        );
                return teams.map((team) => ({
                  seasonName: season.seasonName,
                  teamName: team.name ?? team.abbr ?? "Unknown team",
                  teamAbbr: team.abbr ?? team.name?.slice(0, 3) ?? "?",
                  logoUrl: team.logoUrl ?? null,
                }));
              });
            return [id, winners];
          }),
        ),
      })),
      coachAwardsByConferenceId: Object.fromEntries(
        conferenceIds.map((id) => [
          id,
          count(source.coachAwardsByConferenceId, id),
        ]),
      ),
      gmAwardsByConferenceId: Object.fromEntries(
        conferenceIds.map((id) => [
          id,
          count(source.gmAwardsByConferenceId, id),
        ]),
      ),
    };
  }

  return { overall, seasons };
}

/** Combine the two compact subscription results without transferring raw games. */
export function mergeConferenceViews(
  recent: ConferenceContestBrowserView,
  history: ConferenceContestBrowserView,
): ConferenceContestBrowserView {
  const current = recent.overall;
  const previous = history.overall;
  if (!current) return history;
  if (!previous) return recent;
  const ids = [current.leftConference.id, current.rightConference.id];
  const overall = { ...current };
  for (const key of [
    "championsByConferenceId",
    "headToHeadWinsByConferenceId",
    "playoffWinsByConferenceId",
    "playoffTeamsByConferenceId",
    "finalistsByConferenceId",
    "awardsByConferenceId",
    "coachAwardsByConferenceId",
    "gmAwardsByConferenceId",
  ] as const) {
    overall[key] = Object.fromEntries(
      ids.map((id) => [id, (current[key][id] ?? 0) + (previous[key][id] ?? 0)]),
    );
  }
  overall.trophies = current.trophies.map((trophy) => {
    const older = previous.trophies.find((t) => t.award === trophy.award);
    return {
      ...trophy,
      winnersByConferenceId: Object.fromEntries(
        ids.map((id) => [
          id,
          [
            ...(trophy.winnersByConferenceId[id] ?? []),
            ...(older?.winnersByConferenceId[id] ?? []),
          ],
        ]),
      ),
    };
  });
  return { overall, seasons: [...recent.seasons, ...history.seasons] };
}

export const cleanConferenceName = (name: string) => name.replace(" Hotel", "");

export const getConferenceTone = (
  conference: ConferenceContestConferenceInfo,
) => {
  const value = `${conference.name} ${conference.abbr ?? ""}`.toLowerCase();
  return value.includes("sunview") || value.includes("sv")
    ? { line: "#3b82f6", text: "text-sunview-800" }
    : { line: "#ef4444", text: "text-hotel-800" };
};

/** Formats a head-to-head record, treating a missing one as 0-0. */
export function formatConferenceRecord(record?: ConferenceContestRecord) {
  return formatRecord(record?.wins ?? 0, record?.losses ?? 0);
}
