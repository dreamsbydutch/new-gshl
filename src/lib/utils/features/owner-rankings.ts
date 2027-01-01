import { formatRecord } from "../core/format";
import type { OwnerCheckpointState } from "../../types/owner-rankings";
import { hasFinalScores } from "../domain/matchup-rating";
import type {
  OwnerRankingBrowserEntry,
  GSHLTeam,
  Matchup,
  MatchupType as MatchupTypeValue,
  Owner,
  OwnerLadderBattle,
  OwnerPowerRankingStat,
  OwnerRankingsBrowserViewModel,
  OwnerRankingEntry,
  OwnerRankingRecord,
  OwnerRankingsViewModel,
  Season,
  TeamAward,
  Week,
} from "@gshl-types";
import { AwardsList, MatchupType } from "../domain/constants";
import { isPlayoffMatchupType } from "@gshl-utils/domain/matchup";

/** The ladder's normal reference band. These are guideposts, not hard limits. */
export const OWNER_LADDER_REFERENCE_FLOOR = 0;
export const OWNER_LADDER_REFERENCE_CEILING = 1000;
export const OWNER_LADDER_BASE_RATING = 250;

/**
 * Elo is useful for recent form and opponent strength, but the owner ladder is
 * a career resume. Keeping only a small share of the Elo movement prevents a
 * favorable run or schedule from outweighing years of results.
 */
const OWNER_LADDER_ELO_WEIGHT = 0.15;

export const OWNER_LADDER_PROVISIONAL_GAMES = 10;

export const OWNER_LADDER_BONUSES = {
  playoffAppearance: 8,
  finalsAppearance: 18,
  cup: 40,
  leadershipAward: 20,
  otherAward: 5,
  brophy: -10,
} as const;

export const OWNER_LADDER_POWER_WEIGHTS = {
  numberOne: 1.5,
  topThree: 0.5,
  bottomThree: -0.5,
  lastPlace: -1.5,
} as const;

/**
 * Power form builds at the original per-week rate, then becomes a placement
 * rate once the sample is established. This keeps long careers from receiving
 * an unbounded bonus or penalty merely for having more ranked weeks.
 */
export const OWNER_LADDER_POWER_SAMPLE_WEEKS = 10;

const PLAYOFF_TYPES = new Set<MatchupTypeValue>([
  MatchupType.QUARTER_FINAL,
  MatchupType.SEMI_FINAL,
  MatchupType.FINAL,
]);

interface MutableRecord {
  wins: number;
  losses: number;
  ties: number;
}

interface OwnerLadderState {
  owner: Owner;
  primaryTeam: GSHLTeam | null;
  seasonIds: Set<string>;
  elo: number;
  seedRating: number;
  lastDelta: number;
  achievementBonus: number;
  powerWeeksRanked: number;
  weeksAtNumberOne: number;
  weeksInTopThree: number;
  weeksInBottomThree: number;
  weeksInLastPlace: number;
  overall: MutableRecord;
  conference: MutableRecord;
  playoffs: MutableRecord;
  playoffAppearances: number;
  finalsAppearances: number;
  cups: number;
  totalAwards: number;
  coachAwards: number;
  gmAwards: number;
  otherAwards: number;
  brophyAwards: number;
}

const emptyRecord = (): MutableRecord => ({ wins: 0, losses: 0, ties: 0 });

const normalizeId = (value: unknown) => {
  if (value == null) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim();
  return normalized.length ? normalized : null;
};

const numericScore = (value: unknown): number | null => {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const ownerName = (owner: Owner) =>
  owner.nickName?.trim() ||
  [owner.firstName, owner.lastName].filter(Boolean).join(" ").trim() ||
  `Owner ${owner.id}`;

const gamesPlayed = (record: MutableRecord) =>
  record.wins + record.losses + record.ties;

const recordPercentage = (record: MutableRecord) => {
  const games = gamesPlayed(record);
  return games ? (record.wins + record.ties * 0.5) / games : 0.5;
};

const toRecord = (record: MutableRecord): OwnerRankingRecord => ({
  ...record,
  games: gamesPlayed(record),
  winPercentage: recordPercentage(record),
});

const bayesianPercentage = (record: MutableRecord, priorGames: number) => {
  const games = gamesPlayed(record);
  return (
    (record.wins + record.ties * 0.5 + priorGames * 0.5) / (games + priorGames)
  );
};

export function ownerRecordPoints(
  state: Pick<OwnerLadderState, "overall" | "conference" | "playoffs">,
) {
  const regular = (bayesianPercentage(state.overall, 20) - 0.5) * 300;
  const conference = (bayesianPercentage(state.conference, 10) - 0.5) * 80;
  const playoffs = (bayesianPercentage(state.playoffs, 6) - 0.5) * 120;
  return {
    regular,
    conference,
    playoffs,
    total: regular + conference + playoffs,
  };
}

function achievementPoints(
  state: Pick<
    OwnerLadderState,
    | "playoffAppearances"
    | "finalsAppearances"
    | "cups"
    | "coachAwards"
    | "gmAwards"
    | "otherAwards"
    | "brophyAwards"
  >,
) {
  const b = OWNER_LADDER_BONUSES;
  const postseason =
    state.playoffAppearances * b.playoffAppearance +
    state.finalsAppearances * b.finalsAppearance +
    state.cups * b.cup;
  const awards =
    (state.coachAwards + state.gmAwards) * b.leadershipAward +
    state.otherAwards * b.otherAward +
    state.brophyAwards * b.brophy;
  return { postseason, awards, total: postseason + awards };
}

const powerRankingAdjustment = (
  state: Pick<
    OwnerLadderState,
    | "powerWeeksRanked"
    | "weeksAtNumberOne"
    | "weeksInTopThree"
    | "weeksInBottomThree"
    | "weeksInLastPlace"
  >,
) => {
  if (!state.powerWeeksRanked) return 0;

  const rawAdjustment =
    state.weeksAtNumberOne * OWNER_LADDER_POWER_WEIGHTS.numberOne +
    state.weeksInTopThree * OWNER_LADDER_POWER_WEIGHTS.topThree +
    state.weeksInBottomThree * OWNER_LADDER_POWER_WEIGHTS.bottomThree +
    state.weeksInLastPlace * OWNER_LADDER_POWER_WEIGHTS.lastPlace;
  const exposureWeeks = Math.max(
    state.powerWeeksRanked,
    OWNER_LADDER_POWER_SAMPLE_WEEKS,
  );

  return (rawAdjustment / exposureWeeks) * OWNER_LADDER_POWER_SAMPLE_WEEKS;
};

const ladderRating = (state: OwnerLadderState) =>
  OWNER_LADDER_BASE_RATING +
  (state.elo - OWNER_LADDER_BASE_RATING) * OWNER_LADDER_ELO_WEIGHT +
  state.achievementBonus +
  powerRankingAdjustment(state) +
  ownerRecordPoints(state).total;

/** The published total is authoritative. Older snapshots can only separate the combined form. */
export function ownerRatingBreakdown(entry: OwnerRankingBrowserEntry) {
  const record = ownerRecordPoints({
    overall: entry.overallRecord,
    conference: entry.conferenceRecord,
    playoffs: entry.playoffRecord,
  });
  const achievements = achievementPoints(entry);
  const form =
    entry.gmLadderRating -
    OWNER_LADDER_BASE_RATING -
    record.total -
    achievements.total;
  const power =
    entry.powerWeeksRanked == null
      ? null
      : powerRankingAdjustment({
          ...entry,
          powerWeeksRanked: entry.powerWeeksRanked,
        });
  return {
    base: OWNER_LADDER_BASE_RATING,
    record,
    achievements,
    form,
    power,
    elo: power === null ? null : form - power,
  };
}

export function ownerLadderGames(
  entry: Pick<OwnerRankingBrowserEntry, "overallRecord" | "playoffRecord">,
) {
  return entry.overallRecord.games + entry.playoffRecord.games;
}

const expectedScore = (ratingA: number, ratingB: number) =>
  1 / (1 + 10 ** ((ratingB - ratingA) / 400));

const matchupK = (gameType: MatchupTypeValue) => {
  if (gameType === MatchupType.FINAL) return 40;
  if (gameType === MatchupType.SEMI_FINAL) return 34;
  if (gameType === MatchupType.QUARTER_FINAL) return 28;
  return 20;
};

const matchupActual = (
  homeScore: number,
  awayScore: number,
  gameType: MatchupTypeValue,
) => {
  if (homeScore > awayScore) return 1;
  if (awayScore > homeScore) return 0;
  return isPlayoffMatchupType(gameType) ? 1 : 0.5;
};

const applyRecordResult = (
  home: MutableRecord,
  away: MutableRecord,
  actualHome: number,
) => {
  if (actualHome === 1) {
    home.wins += 1;
    away.losses += 1;
  } else if (actualHome === 0) {
    away.wins += 1;
    home.losses += 1;
  } else {
    home.ties += 1;
    away.ties += 1;
  }
};

const makeState = (
  owner: Owner,
  seedRating: number,
  teams: GSHLTeam[],
): OwnerLadderState => {
  const ownerTeams = teams.filter(
    (team) => normalizeId(team.ownerId) === owner.id,
  );
  const primaryTeam =
    ownerTeams.find((team) => team.isActive) ?? ownerTeams.at(-1) ?? null;
  return {
    owner,
    primaryTeam,
    seasonIds: new Set(ownerTeams.map((team) => String(team.seasonId))),
    elo: seedRating,
    seedRating,
    lastDelta: 0,
    achievementBonus: 0,
    powerWeeksRanked: 0,
    weeksAtNumberOne: 0,
    weeksInTopThree: 0,
    weeksInBottomThree: 0,
    weeksInLastPlace: 0,
    overall: emptyRecord(),
    conference: emptyRecord(),
    playoffs: emptyRecord(),
    playoffAppearances: 0,
    finalsAppearances: 0,
    cups: 0,
    totalAwards: 0,
    coachAwards: 0,
    gmAwards: 0,
    otherAwards: 0,
    brophyAwards: 0,
  };
};

const rankStates = (states: Map<string, OwnerLadderState>) =>
  [...states.values()]
    .sort((a, b) => {
      const ratingDifference = ladderRating(b) - ladderRating(a);
      if (Math.abs(ratingDifference) > 0.0001) return ratingDifference;
      return ownerName(a.owner).localeCompare(ownerName(b.owner));
    })
    .map((state, index) => ({ state, rank: index + 1 }));

const fallbackOwnerFromTeam = (team: GSHLTeam): Owner | null => {
  const id = normalizeId(team.ownerId);
  if (!id) return null;
  return {
    id,
    firstName: team.ownerFirstName ?? "",
    lastName: team.ownerLastName ?? "",
    nickName: team.ownerNickname ?? team.name ?? "",
    email: team.ownerEmail,
    owing: team.ownerOwing ?? 0,
    isActive: team.ownerIsActive,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
};

export function buildOwnerRankings(params: {
  owners: Owner[];
  teams: GSHLTeam[];
  matchups: Matchup[];
  seasons: Season[];
  weeks: Week[];
  teamAwards: TeamAward[];
  powerRankingStats?: OwnerPowerRankingStat[];
  /** Only the compact career ladder may resume. Battle history requires a full replay. */
  resume?: { throughYear: number; state: OwnerCheckpointState };
  capture?: { seasonId: string; save: (state: OwnerCheckpointState) => void };
}): OwnerRankingsViewModel {
  const {
    teams,
    matchups,
    seasons,
    weeks,
    teamAwards,
    powerRankingStats = [],
  } = params;
  const ownerById = new Map(
    params.owners.map((owner) => [String(owner.id), owner]),
  );
  for (const team of teams) {
    const fallback = fallbackOwnerFromTeam(team);
    if (fallback && !ownerById.has(fallback.id))
      ownerById.set(fallback.id, fallback);
  }

  const seasonsAscending = [...seasons].sort((a, b) => a.year - b.year);
  const played = new Set(
    matchups.filter(hasFinalScores).map((game) => String(game.seasonId)),
  );
  const latestSeason =
    [...seasonsAscending]
      .reverse()
      .find((season) => played.has(String(season.id))) ?? null;
  const seasonById = new Map(
    seasons.map((season) => [String(season.id), season]),
  );
  const weekById = new Map(weeks.map((week) => [String(week.id), week]));
  const teamById = new Map(teams.map((team) => [String(team.id), team]));
  const firstSeasonYearByOwner = new Map<string, number>();
  for (const team of teams) {
    const ownerId = normalizeId(team.ownerId);
    const season = seasonById.get(String(team.seasonId));
    if (!ownerId || !season) continue;
    const current = firstSeasonYearByOwner.get(ownerId);
    if (current == null || season.year < current)
      firstSeasonYearByOwner.set(ownerId, season.year);
  }

  const states = new Map<string, OwnerLadderState>();
  for (const saved of params.resume?.state ?? []) {
    const owner = ownerById.get(saved.ownerId);
    if (!owner) throw Error("Checkpoint owner no longer exists");
    const initial = makeState(owner, saved.seedRating, teams);
    states.set(owner.id, {
      ...initial,
      ...saved,
      primaryTeam: initial.primaryTeam,
      overall: { ...saved.overall },
      conference: { ...saved.conference },
      playoffs: { ...saved.playoffs },
    });
  }
  const previousRanks = new Map<string, number>();
  const recentBattles: OwnerLadderBattle[] = [];

  const ensureOwner = (ownerId: string) => {
    const existing = states.get(ownerId);
    if (existing) return existing;
    const owner = ownerById.get(ownerId);
    if (!owner) return null;
    const state = makeState(owner, OWNER_LADDER_BASE_RATING, teams);
    states.set(ownerId, state);
    return state;
  };

  for (const season of seasonsAscending) {
    if (params.resume && Number(season.year) <= params.resume.throughYear)
      continue;
    const entrants = [...ownerById.values()].filter(
      (owner) => firstSeasonYearByOwner.get(owner.id) === season.year,
    );
    for (const owner of entrants) {
      if (!states.has(owner.id)) {
        states.set(owner.id, makeState(owner, OWNER_LADDER_BASE_RATING, teams));
      }
    }

    if (season.id === latestSeason?.id) {
      for (const { state, rank } of rankStates(states))
        previousRanks.set(state.owner.id, rank);
    }

    const seasonMatchups = matchups
      .filter(
        (matchup) =>
          normalizeId(matchup.seasonId) === String(season.id) &&
          hasFinalScores(matchup),
      )
      .sort((a, b) => {
        const weekA = weekById.get(String(a.weekId));
        const weekB = weekById.get(String(b.weekId));
        const weekDifference = (weekA?.weekNum ?? 0) - (weekB?.weekNum ?? 0);
        if (weekDifference) return weekDifference;
        return String(a.createdAt).localeCompare(String(b.createdAt));
      });

    for (const matchup of seasonMatchups) {
      const homeOwnerId = normalizeId(
        teamById.get(String(matchup.homeTeamId))?.ownerId,
      );
      const awayOwnerId = normalizeId(
        teamById.get(String(matchup.awayTeamId))?.ownerId,
      );
      if (!homeOwnerId || !awayOwnerId || homeOwnerId === awayOwnerId) continue;
      const homeState = ensureOwner(homeOwnerId);
      const awayState = ensureOwner(awayOwnerId);
      const homeScore = numericScore(matchup.homeScore);
      const awayScore = numericScore(matchup.awayScore);
      if (!homeState || !awayState || homeScore == null || awayScore == null)
        continue;

      const actualHome = matchupActual(homeScore, awayScore, matchup.gameType);
      const expectedHome = expectedScore(homeState.elo, awayState.elo);
      const marginMultiplier =
        1 + Math.min(Math.abs(homeScore - awayScore), 4) * 0.08;
      const rawDelta =
        matchupK(matchup.gameType) *
        marginMultiplier *
        (actualHome - expectedHome);
      const nextHomeElo = homeState.elo + rawDelta;
      const nextAwayElo = awayState.elo - rawDelta;
      const homeDelta = nextHomeElo - homeState.elo;
      const awayDelta = nextAwayElo - awayState.elo;
      homeState.elo = nextHomeElo;
      awayState.elo = nextAwayElo;
      homeState.lastDelta = homeDelta;
      awayState.lastDelta = awayDelta;

      if (
        matchup.gameType === MatchupType.CONFERENCE ||
        matchup.gameType === MatchupType.NON_CONFERENCE
      ) {
        applyRecordResult(homeState.overall, awayState.overall, actualHome);
      }
      if (matchup.gameType === MatchupType.CONFERENCE) {
        applyRecordResult(
          homeState.conference,
          awayState.conference,
          actualHome,
        );
      }
      if (PLAYOFF_TYPES.has(matchup.gameType)) {
        applyRecordResult(homeState.playoffs, awayState.playoffs, actualHome);
      }

      recentBattles.push({
        matchupId: String(matchup.id),
        seasonId: String(season.id),
        seasonName: season.name,
        gameType: String(matchup.gameType),
        homeOwnerId,
        awayOwnerId,
        homeOwnerName: ownerName(homeState.owner),
        awayOwnerName: ownerName(awayState.owner),
        homeScore,
        awayScore,
        homeDelta,
        awayDelta,
        winnerOwnerId:
          actualHome === 1
            ? homeOwnerId
            : actualHome === 0
              ? awayOwnerId
              : null,
      });
    }

    const playoffOwnerIds = new Set<string>();
    const finalistOwnerIds = new Set<string>();
    const seasonFinal = seasonMatchups.find(
      (matchup) => matchup.gameType === MatchupType.FINAL,
    );
    for (const matchup of seasonMatchups.filter((item) =>
      PLAYOFF_TYPES.has(item.gameType),
    )) {
      const homeOwnerId = normalizeId(
        teamById.get(String(matchup.homeTeamId))?.ownerId,
      );
      const awayOwnerId = normalizeId(
        teamById.get(String(matchup.awayTeamId))?.ownerId,
      );
      if (homeOwnerId) playoffOwnerIds.add(homeOwnerId);
      if (awayOwnerId) playoffOwnerIds.add(awayOwnerId);
      if (matchup.gameType === MatchupType.FINAL) {
        if (homeOwnerId) finalistOwnerIds.add(homeOwnerId);
        if (awayOwnerId) finalistOwnerIds.add(awayOwnerId);
      }
    }
    for (const ownerId of playoffOwnerIds) {
      const state = ensureOwner(ownerId);
      if (!state) continue;
      state.playoffAppearances += 1;
      state.achievementBonus += OWNER_LADDER_BONUSES.playoffAppearance;
    }
    for (const ownerId of finalistOwnerIds) {
      const state = ensureOwner(ownerId);
      if (!state) continue;
      state.finalsAppearances += 1;
      state.achievementBonus += OWNER_LADDER_BONUSES.finalsAppearance;
    }

    const seasonAwards = teamAwards.filter(
      (award) => normalizeId(award.seasonId) === String(season.id),
    );
    const cupAwards = seasonAwards.filter(
      (award) => award.award === AwardsList.GSHL_CUP,
    );
    const cupOwnerIds = new Set<string>();
    for (const award of cupAwards) {
      const ownerId =
        normalizeId(award.ownerId) ??
        normalizeId(teamById.get(String(award.teamId ?? ""))?.ownerId);
      if (ownerId) cupOwnerIds.add(ownerId);
    }
    if (!cupOwnerIds.size && seasonFinal) {
      const homeScore = numericScore(seasonFinal.homeScore);
      const awayScore = numericScore(seasonFinal.awayScore);
      if (homeScore != null && awayScore != null) {
        const winningTeamId =
          homeScore >= awayScore
            ? seasonFinal.homeTeamId
            : seasonFinal.awayTeamId;
        const ownerId = normalizeId(
          teamById.get(String(winningTeamId))?.ownerId,
        );
        if (ownerId) cupOwnerIds.add(ownerId);
      }
    }
    for (const ownerId of cupOwnerIds) {
      const state = ensureOwner(ownerId);
      if (!state) continue;
      state.cups += 1;
      state.achievementBonus += OWNER_LADDER_BONUSES.cup;
    }

    for (const award of seasonAwards) {
      const ownerId =
        normalizeId(award.ownerId) ??
        normalizeId(teamById.get(String(award.teamId ?? ""))?.ownerId);
      const state = ownerId ? ensureOwner(ownerId) : null;
      if (!state) continue;
      state.totalAwards += 1;
      if (award.award === AwardsList.GSHL_CUP) continue;
      if (award.award === AwardsList.BROPHY) {
        state.brophyAwards += 1;
        state.achievementBonus += OWNER_LADDER_BONUSES.brophy;
        continue;
      }
      if (award.award === AwardsList.JACK_ADAMS) {
        state.coachAwards += 1;
        state.achievementBonus += OWNER_LADDER_BONUSES.leadershipAward;
      } else if (award.award === AwardsList.GM_OF_THE_YEAR) {
        state.gmAwards += 1;
        state.achievementBonus += OWNER_LADDER_BONUSES.leadershipAward;
      } else {
        state.otherAwards += 1;
        state.achievementBonus += OWNER_LADDER_BONUSES.otherAward;
      }
    }

    const seasonPowerStats = powerRankingStats.filter(
      (stat) => normalizeId(stat.seasonId) === String(season.id),
    );
    const statsByWeek = new Map<string, OwnerPowerRankingStat[]>();
    for (const stat of seasonPowerStats) {
      const rank = numericScore(stat.powerRk);
      if (rank == null || rank <= 0) continue;
      const weekStats = statsByWeek.get(String(stat.weekId)) ?? [];
      weekStats.push(stat);
      statsByWeek.set(String(stat.weekId), weekStats);
    }
    for (const weekStats of statsByWeek.values()) {
      const lastRank = Math.max(
        ...weekStats.map((stat) => numericScore(stat.powerRk) ?? 0),
      );
      if (lastRank <= 0) continue;
      const bottomThreeThreshold = Math.max(1, lastRank - 2);
      const rankByOwner = new Map<string, number>();
      for (const stat of weekStats) {
        const ownerId = normalizeId(
          teamById.get(String(stat.gshlTeamId))?.ownerId,
        );
        const rank = numericScore(stat.powerRk);
        if (!ownerId || rank == null || rank <= 0) continue;
        const existingRank = rankByOwner.get(ownerId);
        if (existingRank == null || rank < existingRank) {
          rankByOwner.set(ownerId, rank);
        }
      }
      for (const [ownerId, rank] of rankByOwner) {
        const state = ensureOwner(ownerId);
        if (!state) continue;
        state.powerWeeksRanked += 1;
        if (rank === 1) state.weeksAtNumberOne += 1;
        if (rank <= 3) state.weeksInTopThree += 1;
        if (rank >= bottomThreeThreshold) state.weeksInBottomThree += 1;
        if (rank === lastRank) state.weeksInLastPlace += 1;
      }
    }
    if (params.capture?.seasonId === season.id) {
      params.capture.save(
        [...states.values()].map(
          ({ owner, seasonIds, primaryTeam, ...state }) => ({
            ...state,
            ownerId: owner.id,
            seasonsPlayed: seasonIds.size,
            primaryTeam: primaryTeam
              ? {
                  name: primaryTeam.name ?? null,
                  logoUrl: primaryTeam.logoUrl ?? null,
                }
              : null,
            overall: { ...state.overall },
            conference: { ...state.conference },
            playoffs: { ...state.playoffs },
          }),
        ),
      );
    }
  }

  const ownerWithoutHistory = [...ownerById.values()]
    .filter((owner) => !states.has(owner.id))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const owner of ownerWithoutHistory) {
    states.set(owner.id, makeState(owner, OWNER_LADDER_BASE_RATING, teams));
  }

  const finalRanks = rankStates(states);
  const rankings: OwnerRankingEntry[] = finalRanks.map(({ state, rank }) => {
    const previousRank = previousRanks.get(state.owner.id) ?? rank;
    return {
      owner: state.owner,
      rank,
      previousRank,
      rankChange: previousRank - rank,
      displayName: ownerName(state.owner),
      isActive: state.owner.isActive,
      primaryTeam: state.primaryTeam,
      seasonsPlayed: state.seasonIds.size,
      rating: ladderRating(state),
      seedRating: state.seedRating,
      matchupDelta: state.lastDelta,
      performanceAdjustment: ownerRecordPoints(state).total,
      achievementBonus: state.achievementBonus,
      powerRankingAdjustment: powerRankingAdjustment(state),
      powerWeeksRanked: state.powerWeeksRanked,
      weeksAtNumberOne: state.weeksAtNumberOne,
      weeksInTopThree: state.weeksInTopThree,
      weeksInBottomThree: state.weeksInBottomThree,
      weeksInLastPlace: state.weeksInLastPlace,
      overallRecord: toRecord(state.overall),
      conferenceRecord: toRecord(state.conference),
      playoffRecord: toRecord(state.playoffs),
      playoffAppearances: state.playoffAppearances,
      finalsAppearances: state.finalsAppearances,
      cups: state.cups,
      totalAwards: state.totalAwards,
      coachAwards: state.coachAwards,
      gmAwards: state.gmAwards,
      otherAwards: state.otherAwards,
      brophyAwards: state.brophyAwards,
    };
  });

  return {
    rankings,
    recentBattles: recentBattles.slice(-12).reverse(),
    latestSeasonId: latestSeason ? String(latestSeason.id) : null,
    latestSeasonName: latestSeason?.name ?? null,
    activeOwnerCount: rankings.filter((entry) => entry.isActive).length,
    inactiveOwnerCount: rankings.filter((entry) => !entry.isActive).length,
  };
}

/** Removes owner-private and full historical team fields from the browser DTO. */
export function compactOwnerRankings(
  view: OwnerRankingsViewModel,
): OwnerRankingsBrowserViewModel {
  return {
    rankings: view.rankings.map((ranking) => ({
      owner: { id: ranking.owner.id },
      rank: ranking.rank,
      rankChange: ranking.rankChange,
      displayName: ranking.displayName,
      primaryTeam: ranking.primaryTeam
        ? {
            name: ranking.primaryTeam.name,
            logoUrl: ranking.primaryTeam.logoUrl,
          }
        : null,
      seasonsPlayed: ranking.seasonsPlayed,
      gmLadderRating: ranking.rating,
      powerWeeksRanked: ranking.powerWeeksRanked,
      weeksAtNumberOne: ranking.weeksAtNumberOne,
      weeksInTopThree: ranking.weeksInTopThree,
      weeksInBottomThree: ranking.weeksInBottomThree,
      weeksInLastPlace: ranking.weeksInLastPlace,
      overallRecord: ranking.overallRecord,
      conferenceRecord: ranking.conferenceRecord,
      playoffRecord: ranking.playoffRecord,
      playoffAppearances: ranking.playoffAppearances,
      finalsAppearances: ranking.finalsAppearances,
      cups: ranking.cups,
      coachAwards: ranking.coachAwards,
      gmAwards: ranking.gmAwards,
      otherAwards: ranking.otherAwards,
      brophyAwards: ranking.brophyAwards,
    })),
  };
}

export const formatLadderRating = (value: number) =>
  Math.round(value).toLocaleString("en-CA");

export const signedLadderPointsFormat = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export function formatOwnerRecord(record: OwnerRankingRecord) {
  return formatRecord(record.wins, record.losses, record.ties);
}
