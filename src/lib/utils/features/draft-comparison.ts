import type { DraftHistorySeason } from "../../types/draft-history";
import type {
  TeamSeasonStatLine,
  DraftPick,
  GSHLTeam,
  PlayerTotalStatLine,
  Season,
} from "../../types/database";
import { normalizeDateOnlyValue } from "../core/date";
import type { PlayerStatCategoryKey } from "../../types/matchup";
import { draftNumber } from "./draft-history";
import { playerSeasonColumns } from "./player-game-log";
import { formatPlayerProfileStat } from "./player-profile";

export function draftYear(season: Pick<Season, "draftStartAt" | "year">) {
  const date = normalizeDateOnlyValue(season.draftStartAt);
  return date ? Number(date.slice(0, 4)) : season.year - 1;
}

export function draftHistoryByYear(
  history: readonly DraftHistorySeason[],
  seasons: readonly Pick<Season, "id" | "draftStartAt" | "year">[],
) {
  const byId = new Map(seasons.map((season) => [season.id, season]));
  return history.map((entry) => {
    const year = draftYear(byId.get(entry.id) ?? entry);
    return { ...entry, year, name: String(year) };
  });
}

export function draftSeasonStats(
  seasonId: string | null,
  categories: readonly string[],
  totals: readonly (Pick<
    PlayerTotalStatLine,
    "playerId" | "seasonId" | "seasonType" | "posGroup"
  > &
    Partial<Pick<PlayerTotalStatLine, PlayerStatCategoryKey>>)[],
) {
  const columns = [false, true].flatMap((goalie) =>
    playerSeasonColumns(categories, goalie).map((column) => ({
      ...column,
      goalie,
    })),
  );
  const byPlayer = new Map<string, string[]>();
  for (const row of totals) {
    if (row.seasonId !== seasonId || row.seasonType !== "RS") continue;
    byPlayer.set(
      row.playerId,
      columns.map((column) =>
        column.goalie === (row.posGroup === "G")
          ? formatPlayerProfileStat(row[column.field], column.precision)
          : "—",
      ),
    );
  }
  return { columns, byPlayer };
}

const ordinal = new Intl.PluralRules("en", { type: "ordinal" });

export function draftFinish(rank: number | null) {
  if (!rank || rank < 1) return "—";
  const suffixes: Record<string, string> = { one: "st", two: "nd", few: "rd" };
  return rank + (suffixes[ordinal.select(rank)] ?? "th");
}

export function calderScale(
  rows: readonly Pick<TeamSeasonStatLine, "seasonId" | "calderRating">[],
) {
  // As in ownerDraftHistory, an all-zero season has no ratings yet.
  const ratedSeasons = new Set(
    rows
      .filter((row) => (draftNumber(row.calderRating) ?? 0) !== 0)
      .map((row) => row.seasonId),
  );
  const ratings = rows.flatMap((row) => {
    const rating = draftNumber(row.calderRating);
    return rating !== null && ratedSeasons.has(row.seasonId) ? [rating] : [];
  });
  return ratings.length
    ? { min: Math.min(...ratings), max: Math.max(...ratings) }
    : null;
}

export function calderBarWidth(
  rating: number | null,
  scale: ReturnType<typeof calderScale>,
) {
  if (rating === null || !scale) return null;
  if (scale.min === scale.max) return 50;
  return Math.max(
    0,
    Math.min(100, (100 * (rating - scale.min)) / (scale.max - scale.min)),
  );
}

export function draftedSeasons<T extends { id: string; year: number }>(
  seasons: readonly T[],
  picks: readonly Pick<DraftPick, "seasonId" | "playerId" | "isSigning">[],
) {
  const counts = new Map<string, number>();
  for (const pick of picks) {
    if (!pick.playerId || pick.isSigning) continue;
    counts.set(pick.seasonId, (counts.get(pick.seasonId) ?? 0) + 1);
  }
  return seasons
    .flatMap((season) => {
      const pickCount = counts.get(season.id);
      return pickCount ? [{ ...season, pickCount }] : [];
    })
    .sort((a, b) => b.year - a.year);
}

export function draftReviewOptions<T extends { id: string }>(
  drafts: readonly T[],
  currentId: string | undefined,
  selectedId: string | null,
) {
  return {
    reviewId:
      drafts.find((entry) => entry.id === selectedId)?.id ??
      drafts.find((entry) => entry.id === currentId)?.id ??
      drafts[0]?.id,
    pastDrafts: drafts.filter((entry) => entry.id !== currentId),
  };
}

type OwnerTeam = Pick<
  GSHLTeam,
  "id" | "ownerId" | "ownerFirstName" | "ownerLastName" | "name"
>;

function opponentsBeaten(
  standings: NonNullable<DraftHistorySeason["standings"]>,
  teamId: string,
  rank: number,
) {
  const points = standings.reduce(
    (sum, other) =>
      sum +
      (other.teamId === teamId
        ? 0
        : other.rank > rank
          ? 1
          : other.rank === rank
            ? 0.5
            : 0),
    0,
  );
  return points / (standings.length - 1);
}

export const minimumRankedDrafts = 5;
export const priorDrafts = 3;

type DraftStanding = { teamId: string; rank: number; rating?: number };
export const draftScoreFactors = [
  { key: "beaten", label: "Opponents beaten", weight: 40 },
  { key: "margin", label: "Calder margin", weight: 30 },
  { key: "consistency", label: "Top-half consistency", weight: 20 },
  { key: "extremes", label: "Strong vs. poor finishes", weight: 10 },
] as const;

function ratingDistribution(standings: DraftStanding[]) {
  const ratings = standings.flatMap((row) => row.rating ?? []);
  if (ratings.length !== standings.length) return null;
  const mean =
    ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
  const deviation = Math.sqrt(
    ratings.reduce((sum, rating) => sum + (rating - mean) ** 2, 0) /
      ratings.length,
  );
  return { mean, deviation };
}

export function leagueDraftStandings(
  rows: readonly Pick<
    TeamSeasonStatLine,
    "seasonId" | "gshlTeamId" | "calderRk" | "calderRating"
  >[],
  teams: OwnerTeam[],
) {
  const seasons = new Map<string, DraftStanding[]>();
  const rated = new Set<string>();
  for (const row of rows) {
    const rank = draftNumber(row.calderRk);
    const rating = draftNumber(row.calderRating);
    if (!rank || rank < 1 || rating === null) continue;
    if (rating !== 0) rated.add(row.seasonId);
    const standings = seasons.get(row.seasonId) ?? [];
    standings.push({ teamId: row.gshlTeamId, rank, rating });
    seasons.set(row.seasonId, standings);
  }
  return draftStandings(
    [...rated].map((id) => ({ complete: true, standings: seasons.get(id)! })),
    teams,
  );
}

export function draftStandings(
  seasons: { complete: boolean; standings?: DraftStanding[] }[],
  teams: OwnerTeam[],
) {
  const byTeam = new Map(teams.map((team) => [team.id, team]));
  const owners = new Map<
    string,
    { name: string; scores: number[]; margins: number[]; podiums: number }
  >();
  for (const { complete, standings } of seasons) {
    if (!complete || !standings || standings.length < 2) continue;
    const distribution = ratingDistribution(standings);
    for (const { teamId, rank, rating } of standings) {
      const team = byTeam.get(teamId);
      if (!team?.ownerId) continue;
      const owner = owners.get(team.ownerId) ?? {
        name:
          [team.ownerFirstName, team.ownerLastName].filter(Boolean).join(" ") ||
          (team.name ?? "Unknown owner"),
        scores: [] as number[],
        margins: [] as number[],
        podiums: 0,
      };
      const beaten = opponentsBeaten(standings, teamId, rank);
      owner.scores.push(beaten);
      // Compare within each season so differences in Calder scale do not affect careers.
      const margin =
        !distribution || rating === undefined
          ? beaten
          : distribution.deviation === 0
            ? 0.5
            : Math.max(
                0,
                Math.min(
                  1,
                  0.5 +
                    (rating - distribution.mean) / (4 * distribution.deviation),
                ),
              );
      owner.margins.push(margin);
      if (rank <= 3) owner.podiums++;
      owners.set(team.ownerId, owner);
    }
  }
  const rows = Array.from(
    owners,
    ([id, { name, scores, margins, podiums }]) => {
      const drafts = scores.length;
      const beaten = scores.reduce((sum, value) => sum + value, 0);
      const topHalf = scores.filter((value) => value > 0.5).length;
      const midpoint = scores.filter((value) => value === 0.5).length;
      const strong = scores.filter((value) => value >= 0.75).length;
      const poor = scores.filter((value) => value <= 0.25).length;
      const components = {
        beaten: (100 * beaten) / drafts,
        margin: (100 * margins.reduce((sum, value) => sum + value, 0)) / drafts,
        consistency: (100 * (topHalf + midpoint / 2)) / drafts,
        extremes: 50 + (50 * (strong - poor)) / drafts,
      };
      const rawScore = draftScoreFactors.reduce(
        (sum, factor) => sum + (components[factor.key] * factor.weight) / 100,
        0,
      );
      const adjusted =
        (rawScore * drafts + priorDrafts * 50) / (drafts + priorDrafts);
      return {
        id,
        name,
        podiums,
        drafts,
        topHalf,
        qualified: drafts >= minimumRankedDrafts,
        strong,
        poor,
        components,
        rawScore,
        beaten: Math.round(components.beaten * 10) / 10,
        score: Math.round(adjusted * 10) / 10,
      };
    },
  ).sort(
    (a, b) =>
      Number(b.qualified) - Number(a.qualified) ||
      b.score - a.score ||
      b.drafts - a.drafts ||
      a.name.localeCompare(b.name),
  );
  return rows.map((row) => ({
    ...row,
    rank: row.qualified
      ? rows.findIndex((entry) => entry.score === row.score) + 1
      : null,
  }));
}

// Assign leftover percentage points to the largest remainders so the displayed
// column totals 100 even when the shares are thirds.
function positionShares(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return null;
  const shares = counts.map((count) => Math.floor((100 * count) / total));
  const extra = 100 - shares.reduce((sum, share) => sum + share, 0);
  const remainders = counts.map((count, index) => ({
    index,
    remainder: (100 * count) % total,
  }));
  remainders.sort((a, b) => b.remainder - a.remainder);
  for (const { index } of remainders.slice(0, extra))
    shares[index] = shares[index]! + 1;
  return shares;
}

export function careerDraftProfile(
  picks: Pick<DraftPick, "seasonId" | "playerId" | "round" | "isSigning">[],
  players: { id: string; posGroup: string; fullName: string }[],
  history: Pick<
    DraftHistorySeason,
    "id" | "year" | "complete" | "calderRating"
  >[],
) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const draftsWithRounds = new Set<string>();
  const drafted = new Map<string, Set<string>>();
  const counts = new Map<
    string,
    { all: number; first: number; firstThree: number; middle: number }
  >();
  const years = new Set<string>();
  let total = 0;
  for (const pick of picks) {
    if (!pick.playerId || pick.isSigning) continue;
    total++;
    years.add(pick.seasonId);
    const position = byId.get(pick.playerId)?.posGroup ?? "Unknown";
    const count = counts.get(position) ?? {
      all: 0,
      first: 0,
      firstThree: 0,
      middle: 0,
    };
    count.all++;
    counts.set(position, count);
    const seasons = drafted.get(pick.playerId) ?? new Set<string>();
    seasons.add(pick.seasonId);
    drafted.set(pick.playerId, seasons);
    const round = Number(pick.round);
    if (Number.isInteger(round) && round > 0) {
      if (round === 1) count.first++;
      if (round <= 3) count.firstThree++;
      if (round >= 3 && round <= 7) count.middle++;
      draftsWithRounds.add(pick.seasonId);
    }
  }
  const trend = history
    .flatMap(({ year, complete, calderRating }) =>
      complete && calderRating != null ? [{ year, calderRating }] : [],
    )
    .sort((a, b) => a.year - b.year);
  const ratings = trend.map((point) => point.calderRating);
  const average = (values: number[]) =>
    values.reduce((sum, n) => sum + n, 0) / values.length;
  const form =
    ratings.length >= 5
      ? {
          recent: average(ratings.slice(-3)),
          earlier: average(ratings.slice(0, -3)),
          earlierCount: ratings.length - 3,
        }
      : null;
  const yearById = new Map(history.map((season) => [season.id, season.year]));
  const repeat = [...drafted]
    .filter(([, seasons]) => seasons.size > 1)
    .map(([id, seasons]) => ({
      id,
      name: byId.get(id)?.fullName ?? "Unknown player",
      drafts: seasons.size,
      years: [...seasons]
        .map((id) => yearById.get(id) ?? null)
        .sort((a, b) => (a ?? Infinity) - (b ?? Infinity)),
    }))
    .sort((a, b) => b.drafts - a.drafts || a.name.localeCompare(b.name));
  const positions = [...counts].sort(
    ([a, left], [b, right]) => right.all - left.all || a.localeCompare(b),
  );
  const all = positionShares(positions.map(([, count]) => count.all));
  const first = positionShares(positions.map(([, count]) => count.first));
  const firstThree = positionShares(
    positions.map(([, count]) => count.firstThree),
  );
  const middle = positionShares(positions.map(([, count]) => count.middle));
  return {
    total,
    drafts: years.size,
    unique: drafted.size,
    repeat,
    form,
    trend,
    averageRating: ratings.length ? average(ratings) : null,
    redrafts: [...drafted.values()].reduce(
      (sum, seasons) => sum + seasons.size - 1,
      0,
    ),
    draftsWithRounds: draftsWithRounds.size,
    positions: positions.map(([position], index) => ({
      position,
      allPicks: all?.[index] ?? 0,
      firstRound: first?.[index] ?? null,
      firstThreeRounds: firstThree?.[index] ?? null,
      middleRounds: middle?.[index] ?? null,
    })),
  };
}

export function draftNeighbors<T extends { id: string }>(
  newestFirst: T[],
  id: string,
) {
  const index = newestFirst.findIndex((entry) => entry.id === id);
  return {
    older: index < 0 ? undefined : newestFirst[index + 1],
    newer: index > 0 ? newestFirst[index - 1] : undefined,
  };
}
