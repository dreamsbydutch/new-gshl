import type {
  CalderScale,
  CareerDraftProfile,
  DraftHistorySeason,
  DraftPick,
  DraftSeasonStats,
  DraftStandingEntry,
  DraftStandingInput,
  GSHLTeam,
  Player,
  PlayerStatCategoryKey,
  PlayerTotalStatLine,
  Season,
  TeamSeasonStatLine,
} from "@gshl-types";
import { normalizeDateOnlyValue } from "../core/date";
import { formatRank } from "../core/format";
import { PositionGroup, SeasonType } from "../domain/constants";
import { draftNumber } from "./draft-history";
import { playerSeasonColumns } from "./player-game-log";
import { formatPlayerProfileStat } from "./player-profile";

export const minimumRankedDrafts = 5;
export const priorDrafts = 3;

export const draftScoreFactors = [
  { key: "beaten", label: "Opponents beaten", weight: 40 },
  { key: "margin", label: "Calder margin", weight: 30 },
  { key: "consistency", label: "Top-half consistency", weight: 20 },
  { key: "extremes", label: "Strong vs. poor finishes", weight: 10 },
] as const;

type OwnerTeam = Pick<
  GSHLTeam,
  "id" | "ownerId" | "ownerFirstName" | "ownerLastName" | "name"
>;

const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

/** An all-zero season has no published Calder ratings yet. */
function ratedSeasonIds(
  rows: readonly Pick<TeamSeasonStatLine, "seasonId" | "calderRating">[],
) {
  const rated = new Set<string>();
  for (const row of rows) {
    if ((draftNumber(row.calderRating) ?? 0) !== 0) rated.add(row.seasonId);
  }
  return rated;
}

export function draftYear(season: Pick<Season, "draftStartAt" | "year">) {
  const date = normalizeDateOnlyValue(season.draftStartAt);
  return date ? Number(date.slice(0, 4)) : Number(season.year) - 1;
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
): DraftSeasonStats {
  const columns = [false, true].flatMap((goalie) =>
    playerSeasonColumns(categories, goalie).map((column) => ({
      ...column,
      goalie,
    })),
  );
  const byPlayer = new Map<string, string[]>();
  if (!seasonId || !columns.length) return { columns, byPlayer };
  for (const row of totals) {
    if (
      row.seasonId !== seasonId ||
      row.seasonType !== SeasonType.REGULAR_SEASON
    ) {
      continue;
    }
    byPlayer.set(
      row.playerId,
      columns.map((column) =>
        column.goalie === (row.posGroup === PositionGroup.G)
          ? formatPlayerProfileStat(row[column.field], column.precision)
          : "—",
      ),
    );
  }
  return { columns, byPlayer };
}

export function draftFinish(rank: number | null) {
  return rank != null && Number.isInteger(rank) && rank >= 1
    ? formatRank(rank)
    : "—";
}

export function calderScale(
  rows: readonly Pick<TeamSeasonStatLine, "seasonId" | "calderRating">[],
): CalderScale | null {
  const rated = ratedSeasonIds(rows);
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    if (!rated.has(row.seasonId)) continue;
    const rating = draftNumber(row.calderRating);
    if (rating === null) continue;
    if (rating < min) min = rating;
    if (rating > max) max = rating;
  }
  return min <= max ? { min, max } : null;
}

export function calderBarWidth(
  rating: number | null,
  scale: CalderScale | null,
) {
  if (rating === null || !Number.isFinite(rating) || !scale) return null;
  if (scale.min === scale.max) return 50;
  return clampPercent((100 * (rating - scale.min)) / (scale.max - scale.min));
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

function opponentsBeaten(
  standings: readonly DraftStandingInput[],
  teamId: string,
  rank: number,
) {
  let points = 0;
  for (const other of standings) {
    if (other.teamId === teamId) continue;
    if (other.rank > rank) points += 1;
    else if (other.rank === rank) points += 0.5;
  }
  return points / (standings.length - 1);
}

function ratingDistribution(standings: readonly DraftStandingInput[]) {
  let sum = 0;
  for (const row of standings) {
    if (typeof row.rating !== "number" || !Number.isFinite(row.rating)) {
      return null;
    }
    sum += row.rating;
  }
  const mean = sum / standings.length;
  let variance = 0;
  for (const row of standings) variance += (row.rating! - mean) ** 2;
  return { mean, deviation: Math.sqrt(variance / standings.length) };
}

export function leagueDraftStandings(
  rows: readonly Pick<
    TeamSeasonStatLine,
    "seasonId" | "gshlTeamId" | "calderRk" | "calderRating"
  >[],
  teams: readonly OwnerTeam[],
): DraftStandingEntry[] {
  const rated = ratedSeasonIds(rows);
  const seasons = new Map<string, DraftStandingInput[]>();
  for (const row of rows) {
    if (!rated.has(row.seasonId)) continue;
    const rank = draftNumber(row.calderRk);
    const rating = draftNumber(row.calderRating);
    if (rank === null || rating === null) continue;
    const standings = seasons.get(row.seasonId) ?? [];
    standings.push({ teamId: row.gshlTeamId, rank, rating });
    seasons.set(row.seasonId, standings);
  }
  return draftStandings(
    [...seasons.values()].map((standings) => ({ complete: true, standings })),
    teams,
  );
}

export function draftStandings(
  seasons: readonly { complete: boolean; standings?: DraftStandingInput[] }[],
  teams: readonly OwnerTeam[],
): DraftStandingEntry[] {
  const byTeam = new Map(teams.map((team) => [team.id, team]));
  const owners = new Map<
    string,
    { name: string; scores: number[]; margins: number[]; podiums: number }
  >();
  for (const { complete, standings } of seasons) {
    if (!complete || !standings) continue;
    const valid = standings.filter(
      (entry) => Number.isInteger(entry.rank) && entry.rank >= 1,
    );
    // Each team gets one result per draft. A duplicated result must not
    // count as an extra opponent or qualify an owner a year early.
    if (
      valid.length < 2 ||
      new Set(valid.map((t) => t.teamId)).size !== valid.length
    )
      continue;
    const distribution = ratingDistribution(valid);
    for (const { teamId, rank, rating } of valid) {
      const team = byTeam.get(teamId);
      if (!team?.ownerId) continue;
      const owner = owners.get(team.ownerId) ?? {
        name:
          [team.ownerFirstName, team.ownerLastName].filter(Boolean).join(" ") ||
          (team.name ?? "Unknown owner"),
        scores: [],
        margins: [],
        podiums: 0,
      };
      const beaten = opponentsBeaten(valid, teamId, rank);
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
      let beatenSum = 0;
      let topHalf = 0;
      let midpoint = 0;
      let strong = 0;
      let poor = 0;
      for (const value of scores) {
        beatenSum += value;
        if (value > 0.5) topHalf++;
        else if (value === 0.5) midpoint++;
        if (value >= 0.75) strong++;
        if (value <= 0.25) poor++;
      }
      const components = {
        beaten: (100 * beatenSum) / drafts,
        margin: (100 * margins.reduce((sum, value) => sum + value, 0)) / drafts,
        consistency: (100 * (topHalf + midpoint / 2)) / drafts,
        extremes: 50 + (50 * (strong - poor)) / drafts,
      };
      const rawScore = draftScoreFactors.reduce(
        (sum, factor) => sum + (components[factor.key] * factor.weight) / 100,
        0,
      );
      const adjusted = clampPercent(
        (rawScore * drafts + priorDrafts * 50) / (drafts + priorDrafts),
      );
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
        score: adjusted,
      };
    },
  ).sort(
    (a, b) =>
      Number(b.qualified) - Number(a.qualified) ||
      b.score - a.score ||
      b.drafts - a.drafts ||
      a.name.localeCompare(b.name),
  );
  let lastRank = 0;
  return rows.map((row, index) => {
    if (!row.qualified) return { ...row, rank: null };
    if (index === 0 || Math.abs(row.score - rows[lastRank - 1]!.score) > 1e-9) {
      lastRank = index + 1;
    }
    return { ...row, rank: lastRank };
  });
}

// Assign leftover percentage points to the largest remainders so the displayed
// column totals 100 even when the shares are thirds.
function positionShares(counts: readonly number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return null;
  const shares = counts.map((count) => Math.floor((100 * count) / total));
  const extra = 100 - shares.reduce((sum, share) => sum + share, 0);
  const remainders = counts
    .map((count, index) => ({ index, remainder: (100 * count) % total }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of remainders.slice(0, extra)) {
    shares[index] = shares[index]! + 1;
  }
  return shares;
}

export function careerDraftProfile(
  picks: readonly Pick<
    DraftPick,
    "seasonId" | "playerId" | "round" | "isSigning"
  >[],
  players: readonly Pick<Player, "id" | "posGroup" | "fullName">[],
  history: readonly Pick<
    DraftHistorySeason,
    "id" | "year" | "complete" | "calderRating" | "capitalEfficiency"
  >[],
): CareerDraftProfile {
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
    const round = draftNumber(pick.round);
    if (round !== null && Number.isInteger(round) && round > 0) {
      if (round === 1) count.first++;
      if (round <= 3) count.firstThree++;
      if (round >= 3 && round <= 7) count.middle++;
      draftsWithRounds.add(pick.seasonId);
    }
  }
  const efficiencies = history.flatMap((s) =>
    s.complete &&
    s.capitalEfficiency != null &&
    Number.isFinite(s.capitalEfficiency)
      ? [s.capitalEfficiency]
      : [],
  );
  const trend = history
    .flatMap(({ year, complete, calderRating }) =>
      complete &&
      typeof calderRating === "number" &&
      Number.isFinite(calderRating)
        ? [{ year, calderRating }]
        : [],
    )
    .sort((a, b) => a.year - b.year);
  const ratings = trend.map((point) => point.calderRating);
  const average = (values: readonly number[]) =>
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
        .map((seasonId) => yearById.get(seasonId) ?? null)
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
  let redrafts = 0;
  for (const seasons of drafted.values()) redrafts += seasons.size - 1;
  return {
    total,
    drafts: years.size,
    unique: drafted.size,
    repeat,
    form,
    trend,
    ...(efficiencies.length
      ? {
          capitalAdjusted: {
            drafts: efficiencies.length,
            rating:
              (efficiencies.reduce((a, b) => a + b, 0) + 50 * priorDrafts) /
              (efficiencies.length + priorDrafts),
          },
        }
      : {}),
    averageRating: ratings.length ? average(ratings) : null,
    redrafts,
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
  newestFirst: readonly T[],
  id: string,
) {
  const index = newestFirst.findIndex((entry) => entry.id === id);
  return {
    older: index < 0 ? undefined : newestFirst[index + 1],
    newer: index > 0 ? newestFirst[index - 1] : undefined,
  };
}
