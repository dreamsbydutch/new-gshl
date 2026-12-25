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

export function draftStandings(
  seasons: Pick<DraftHistorySeason, "complete" | "standings">[],
  teams: OwnerTeam[],
) {
  const byTeam = new Map(teams.map((team) => [team.id, team]));
  const owners = new Map<
    string,
    { name: string; scores: number[]; podiums: number }
  >();
  for (const { complete, standings } of seasons) {
    if (!complete || !standings || standings.length < 2) continue;
    for (const { teamId, rank } of standings) {
      const team = byTeam.get(teamId);
      if (!team?.ownerId) continue;
      const owner = owners.get(team.ownerId) ?? {
        name:
          [team.ownerFirstName, team.ownerLastName].filter(Boolean).join(" ") ||
          (team.name ?? "Unknown owner"),
        scores: [] as number[],
        podiums: 0,
      };
      owner.scores.push(opponentsBeaten(standings, teamId, rank));
      if (rank <= 3) owner.podiums++;
      owners.set(team.ownerId, owner);
    }
  }
  const rows = Array.from(owners, ([id, { name, scores, podiums }]) => ({
    id,
    name,
    podiums,
    drafts: scores.length,
    score:
      Math.round(
        (1000 * scores.reduce((sum, value) => sum + value, 0)) / scores.length,
      ) / 10,
  })).sort(
    (a, b) =>
      b.score - a.score || b.drafts - a.drafts || a.name.localeCompare(b.name),
  );
  return rows.map((row) => ({
    ...row,
    rank: rows.findIndex((entry) => entry.score === row.score) + 1,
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
  picks: Pick<
    DraftPick,
    "seasonId" | "playerId" | "pick" | "round" | "isSigning"
  >[],
  players: { id: string; posGroup: string; fullName: string }[],
  history: Pick<
    DraftHistorySeason,
    "id" | "year" | "name" | "complete" | "standings" | "calderRating"
  >[],
  ownerTeams: ReadonlySet<string>,
) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const ordered = new Map<
    string,
    { slot: number; position: string; name: string }[]
  >();
  const firstRounds = new Map<string, Map<string, number>>();
  const drafted = new Map<string, Set<string>>();
  const counts = new Map<
    string,
    { all: number; first: number; firstThree: number }
  >();
  const years = new Set<string>();
  let total = 0;
  for (const pick of picks) {
    if (!pick.playerId || pick.isSigning) continue;
    total++;
    years.add(pick.seasonId);
    const position = byId.get(pick.playerId)?.posGroup ?? "Unknown";
    const count = counts.get(position) ?? { all: 0, first: 0, firstThree: 0 };
    count.all++;
    counts.set(position, count);
    const seasons = drafted.get(pick.playerId) ?? new Set<string>();
    seasons.add(pick.seasonId);
    drafted.set(pick.playerId, seasons);
    const round = Number(pick.round);
    if (Number.isInteger(round) && round > 0) {
      if (round === 1) count.first++;
      if (round <= 3) count.firstThree++;
      const byPosition =
        firstRounds.get(pick.seasonId) ?? new Map<string, number>();
      byPosition.set(
        position,
        Math.min(round, byPosition.get(position) ?? Infinity),
      );
      firstRounds.set(pick.seasonId, byPosition);
    }
    const slot = Number(pick.pick);
    if (Number.isInteger(slot) && slot > 0) {
      const selections = ordered.get(pick.seasonId) ?? [];
      selections.push({
        slot,
        position,
        name: byId.get(pick.playerId)?.fullName ?? "Unknown player",
      });
      ordered.set(pick.seasonId, selections);
    }
  }
  for (const selections of ordered.values())
    selections.sort((a, b) => a.slot - b.slot);
  const timeline = [...history]
    .sort((a, b) => b.year - a.year)
    .map((season) => {
      const standings = season.standings ?? [];
      const team = standings.find((row) => ownerTeams.has(row.teamId));
      const ranked =
        season.complete && team && standings.length > 1 ? team : null;
      return {
        id: season.id,
        name: season.name,
        year: season.year,
        firstThree: ordered.get(season.id)?.slice(0, 3) ?? [],
        finish: ranked?.rank ?? null,
      };
    })
    .filter((row) => years.has(row.id) || row.finish !== null);
  const trend = history
    .flatMap(({ year, complete, calderRating }) =>
      complete && calderRating != null ? [{ year, calderRating }] : [],
    )
    .sort((a, b) => a.year - b.year);
  const ratings = trend.map((point) => point.calderRating);
  const average = (values: number[]) =>
    values.reduce((sum, n) => sum + n, 0) / values.length;
  const openings = timeline
    .map((row) => row.firstThree)
    .filter(
      (picks) =>
        picks.length === 3 &&
        picks.every((pick) => pick.position !== "Unknown"),
    );
  const openingShift =
    openings.length < 5
      ? null
      : ["F", "D", "G"]
          .map((position) => {
            const share = (drafts: typeof openings) =>
              Math.round(
                (100 *
                  drafts.flat().filter((pick) => pick.position === position)
                    .length) /
                  (3 * drafts.length),
              );
            const recent = share(openings.slice(0, 3));
            const earlier = share(openings.slice(3));
            return {
              position,
              recent,
              earlier,
              earlierCount: openings.length - 3,
              change: Math.abs(recent - earlier),
            };
          })
          .sort((a, b) => b.change - a.change)[0];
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
  return {
    total,
    drafts: years.size,
    unique: drafted.size,
    repeat,
    timeline,
    openingShift,
    form,
    trend,
    averageRating: ratings.length ? average(ratings) : null,
    redrafts: [...drafted.values()].reduce(
      (sum, seasons) => sum + seasons.size - 1,
      0,
    ),
    draftsWithRounds: firstRounds.size,
    positions: positions.map(([position], index) => {
      const rounds = [...firstRounds.values()]
        .flatMap((byPosition) => byPosition.get(position) ?? [])
        .sort((a, b) => a - b);
      const mid = Math.floor(rounds.length / 2);
      return {
        position,
        allPicks: all?.[index] ?? 0,
        firstRound: first?.[index] ?? null,
        firstThreeRounds: firstThree?.[index] ?? null,
        medianRound: rounds.length
          ? (rounds[mid]! + rounds[Math.floor((rounds.length - 1) / 2)]!) / 2
          : null,
      };
    }),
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
