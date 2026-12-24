import type { DraftHistorySeason } from "../../types/draft-history";
import type {
  TeamSeasonStatLine,
  DraftPick,
  GSHLTeam,
  PlayerTotalStatLine,
} from "../../types/database";
import type { PlayerStatCategoryKey } from "../../types/matchup";
import { draftNumber } from "./draft-history";
import { playerSeasonColumns } from "./player-game-log";
import { formatPlayerProfileStat } from "./player-profile";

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
      owner.scores.push(points / (standings.length - 1));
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

export function careerDraftProfile(
  picks: Pick<DraftPick, "seasonId" | "playerId" | "pick" | "isSigning">[],
  players: { id: string; posGroup: string; fullName: string }[],
) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const opening = new Map<string, { slot: number; position: string }>();
  const drafted = new Map<string, Set<string>>();
  const counts = new Map<string, number>();
  const years = new Set<string>();
  let total = 0;
  for (const pick of picks) {
    if (!pick.playerId || pick.isSigning) continue;
    total++;
    years.add(pick.seasonId);
    const position = byId.get(pick.playerId)?.posGroup ?? "Unknown";
    counts.set(position, (counts.get(position) ?? 0) + 1);
    const seasons = drafted.get(pick.playerId) ?? new Set<string>();
    seasons.add(pick.seasonId);
    drafted.set(pick.playerId, seasons);
    const slot = Number(pick.pick);
    if (
      Number.isInteger(slot) &&
      slot > 0 &&
      slot < (opening.get(pick.seasonId)?.slot ?? Infinity)
    )
      opening.set(pick.seasonId, { slot, position });
  }
  const repeat = [...drafted]
    .filter(([, seasons]) => seasons.size > 1)
    .map(([id, seasons]) => ({
      id,
      name: byId.get(id)?.fullName ?? "Unknown player",
      drafts: seasons.size,
    }))
    .sort((a, b) => b.drafts - a.drafts || a.name.localeCompare(b.name));
  return {
    total,
    drafts: years.size,
    unique: drafted.size,
    repeat,
    openings: opening.size,
    positions: [...counts]
      .map(([position, count]) => ({
        position,
        count,
        first: [...opening.values()].filter(
          (pick) => pick.position === position,
        ).length,
      }))
      .sort(
        (a, b) => b.count - a.count || a.position.localeCompare(b.position),
      ),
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
