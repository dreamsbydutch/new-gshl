import type { HockeyRatings, HockeySeasons } from "../../types/hockey-ratings";
import type {
  HockeyContractRatings,
  HockeyRate,
} from "../../types/hockey-value";
import type { NhlGoalieUsageArtifact } from "../../types/nhl-goalie-usage";
import type { NhlLineupUsageArtifact } from "../../types/nhl-lineup-usage";
import type { NhlOrganizations } from "../../types/nhl-organizations";
import type { NhlRosterTalentPlayer } from "../../types/nhl-roster-talent";
import { formatSignedScore } from "../core/format";
import { rankConditionalNhlRosterTalent } from "./nhl-conditional-roster-talent";
import { predictNhlGoalieUsage } from "./nhl-goalie-usage";
import { predictNhlLineupUsage } from "./nhl-lineup-usage";
import { rankNhlRosterTalent } from "./nhl-roster-talent";

/**
 * Season rating of someone who added nothing all season, so a missed season
 * counts like any missed game. From SCALE in hockey_season.py: a value of zero.
 */
export const NO_GAMES_SEASON_RATING = 50 - (50 * 5.623) / (23.362 - 5.623);

/** Goals above a fringe player. These add up across a lineup; ratings do not. */
export function formatGoalsValue(goals: number | null | undefined) {
  return formatSignedScore(goals == null ? null : Number(goals.toFixed(1)), 1);
}

/** Empty until the nightly file carries goals an hour. */
export function hockeyRates(
  data: HockeyRatings | undefined,
): ReadonlyMap<number, HockeyRate> {
  return new Map(
    (data?.rows ?? []).flatMap(({ nhlPlayerId, position, goalsPer60 }) =>
      goalsPer60 == null ? [] : [[nhlPlayerId, { position, goalsPer60 }]],
    ),
  );
}

/**
 * Every club's best available lineup in goals above fringe players over 82
 * games. Talent sets each player's rate. Ice time comes from the usage
 * forecasts, or from standard lineup slots, and shares one budget per club.
 * It assumes a healthy roster and does not forecast injuries.
 */
export function buildHockeyLineups(
  organizations: NhlOrganizations,
  rates: ReadonlyMap<number, HockeyRate>,
  usage: NhlLineupUsageArtifact,
  goalieUsage: NhlGoalieUsageArtifact,
  targetYear: number,
  mode: "projected" | "standard" = "projected",
) {
  if (
    organizations.seasonId !== (targetYear - 1) * 10000 + targetYear ||
    (mode === "projected" &&
      [usage, goalieUsage].some((m) => m.cutoffYear !== targetYear - 1))
  )
    throw Error("NHL rosters and ice time must match the rated season");
  return rankConditionalNhlRosterTalent(
    organizations.teams.map((team) => ({
      id: `nhl:${team.abbr}`,
      name: team.name,
      abbr: team.abbr,
      selectionPolicy: "nhl-first" as const,
      roster: team.roster.map((player) => {
        const goalie = player.position === "G";
        const rated = rates.get(player.nhlPlayerId);
        const ratePer60 =
          rated && (rated.position === "G") === goalie
            ? rated.goalsPer60
            : null;
        const skaterRole =
          mode === "projected" && !goalie
            ? predictNhlLineupUsage(usage, player.nhlPlayerId, targetYear)
            : null;
        const goalieRole =
          mode === "projected" && goalie
            ? predictNhlGoalieUsage(goalieUsage, player.nhlPlayerId, targetYear)
            : null;
        const role = goalieRole ?? skaterRole;
        const roleMatches = skaterRole?.position === player.position;
        const roleSupported =
          mode === "standard" ||
          (role?.status === "supported" && (goalie || roleMatches));
        return {
          ...player,
          id: `nhl:${player.nhlPlayerId}`,
          ratePer60,
          projectedGoalieRoleWeight: goalieRole?.roleWeight ?? null,
          projectedMinutesPerAppearance: roleMatches
            ? skaterRole.minutesPerAppearance
            : null,
          deploymentReasons: role?.reasons ?? [],
          status:
            ratePer60 === null
              ? ("unavailable" as const)
              : roleSupported
                ? ("qualified" as const)
                : ("research" as const),
        };
      }),
    })),
    mode,
  );
}

/**
 * A finished season's clubs, from the games each player appeared in. Someone
 * with several clubs is listed at each, and the total is given to none.
 */
export function buildHockeySeasonTeams(
  teams: readonly { id: string; name: string; abbr: string }[],
  seasons: HockeySeasons,
  seasonStartYear: number,
) {
  const known = new Map(teams.map((team) => [team.abbr, team]));
  const clubs = new Map<
    string,
    {
      roster: NhlRosterTalentPlayer[];
      unallocated: { id: string; playerName: string }[];
    }
  >();
  for (const row of seasons.get(seasonStartYear + 1) ?? []) {
    const person = { id: `nhl:${row.nhlPlayerId}`, playerName: row.name };
    for (const abbr of row.teams) {
      const club = clubs.get(abbr) ?? { roster: [], unallocated: [] };
      clubs.set(abbr, club);
      if (row.teams.length > 1) club.unallocated.push(person);
      else
        club.roster.push({
          ...person,
          nhlPlayerId: row.nhlPlayerId,
          position: row.position,
          gar: row.goals ?? null,
          status: row.goals == null ? "unavailable" : "qualified",
        });
    }
  }
  return rankNhlRosterTalent(
    [...clubs].map(([abbr, club]) => ({
      id: known.get(abbr)?.id ?? `nhl:${abbr}`,
      name: known.get(abbr)?.name ?? abbr,
      abbr,
      ...club,
    })),
  );
}

/** Both ratings for one contract. A covered season without games earns nothing. */
export function contractHockeyRatings(
  contract: {
    nhlPlayerId?: number | null;
    startSeasonStartYear: number;
    expirySeasonStartYear: number;
  },
  /** Each finished season's ratings by NHL player ID, by the year it ends. */
  finished: ReadonlyMap<number, ReadonlyMap<number, number>>,
  current: {
    seasonStartYear: number;
    byId: ReadonlyMap<number, HockeyRatings["rows"][number]>;
  },
): HockeyContractRatings {
  const id = contract.nhlPlayerId;
  const now = id ? current.byId.get(id) : undefined;
  const length =
    contract.expirySeasonStartYear - contract.startSeasonStartYear + 1;
  const seasons = Array.from({ length: Math.max(0, length) }, (_, i) => {
    const seasonStartYear = contract.startSeasonStartYear + i;
    if (seasonStartYear > current.seasonStartYear)
      return { seasonStartYear, rating: null, state: "future" as const };
    if (seasonStartYear === current.seasonStartYear)
      return {
        seasonStartYear,
        rating: now?.season?.rating ?? null,
        state: "in-progress" as const,
      };
    const ratings = finished.get(seasonStartYear + 1);
    if (!id || !ratings)
      return { seasonStartYear, rating: null, state: "not-covered" as const };
    const rating = ratings.get(id);
    return rating === undefined
      ? {
          seasonStartYear,
          rating: NO_GAMES_SEASON_RATING,
          state: "no-games" as const,
        }
      : { seasonStartYear, rating, state: "rated" as const };
  });
  const past = seasons.filter(
    (s) => s.seasonStartYear < current.seasonStartYear,
  );
  const covered = past.filter((s) => s.rating !== null);
  return {
    seasons,
    average:
      past.length && covered.length === past.length
        ? covered.reduce((sum, s) => sum + s.rating!, 0) / past.length
        : null,
    completed: past.length,
    covered: covered.length,
    talent:
      contract.expirySeasonStartYear >= current.seasonStartYear
        ? (now?.talent?.rating ?? null)
        : null,
  };
}
