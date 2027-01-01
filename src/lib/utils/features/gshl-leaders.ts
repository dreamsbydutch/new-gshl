import type {
  GSHLLeaderCategoryBoard,
  GSHLLeaderStatKey,
  GSHLPlayerLeaderEntry,
  GSHLTeam,
  GSHLTeamLeaderEntry,
  Player,
  PlayerTotalStatLine,
  Season,
  TeamSeasonStatLine,
} from "@gshl-types";

const SKATER_CATEGORIES: readonly {
  stat: GSHLLeaderStatKey;
  label: string;
}[] = [
  { stat: "P", label: "Points" },
  { stat: "G", label: "Goals" },
  { stat: "A", label: "Assists" },
  { stat: "PPP", label: "Power Play Points" },
  { stat: "SOG", label: "Shots on Goal" },
  { stat: "HIT", label: "Hits" },
  { stat: "BLK", label: "Blocked Shots" },
  { stat: "Rating", label: "GSHL Grade" },
];

const GOALIE_CATEGORIES: readonly {
  stat: GSHLLeaderStatKey;
  label: string;
}[] = [
  { stat: "W", label: "Wins" },
  { stat: "GAA", label: "Goals Against Avg" },
  { stat: "SVP", label: "Save %" },
  { stat: "Rating", label: "GSHL Grade" },
];

const TEAM_CATEGORIES: readonly {
  stat: GSHLLeaderStatKey;
  label: string;
}[] = [
  { stat: "P", label: "Points" },
  { stat: "G", label: "Goals" },
  { stat: "A", label: "Assists" },
  { stat: "PPP", label: "Power Play Points" },
  { stat: "SOG", label: "Shots on Goal" },
  { stat: "HIT", label: "Hits" },
  { stat: "BLK", label: "Blocked Shots" },
  { stat: "W", label: "Goalie Wins" },
  { stat: "GAA", label: "Goals Against Avg" },
  { stat: "SVP", label: "Save %" },
  { stat: "Rating", label: "Team Grade" },
];

function parseNumeric(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatGSHLLeaderValue(
  stat: GSHLLeaderStatKey,
  value: number,
): string {
  if (stat === "GAA") return value.toFixed(2);
  if (stat === "SVP") return value.toFixed(3).replace(/^0/, "");
  if (stat === "Rating") return value.toFixed(1);
  return Math.round(value).toLocaleString("en-US");
}

function isAscendingStat(stat: GSHLLeaderStatKey): boolean {
  return stat === "GAA";
}

function resolvePlayerNhlTeam(
  row: PlayerTotalStatLine,
  player?: Player,
): string {
  const fromRow = Array.isArray(row.nhlTeam)
    ? row.nhlTeam[row.nhlTeam.length - 1]
    : row.nhlTeam;
  return (fromRow?.trim() ? fromRow : (player?.nhlTeam ?? "")).trim();
}

export function buildGSHLPlayerLeaderBoards(
  totals: readonly PlayerTotalStatLine[],
  players: readonly Player[],
  teams: readonly GSHLTeam[],
  limit = 5,
): GSHLLeaderCategoryBoard<GSHLPlayerLeaderEntry>[] {
  const regularSeasonRows = totals.filter((row) => row.seasonType === "RS");
  const sourceRows = regularSeasonRows.length ? regularSeasonRows : totals;
  const activeRows = sourceRows.filter(
    (row) => (parseNumeric(row.GP) ?? 0) > 0,
  );
  const playerById = new Map(
    players.map((player) => [String(player.id), player]),
  );
  const teamById = new Map(teams.map((team) => [String(team.id), team]));

  const skaters = activeRows.filter((row) => row.posGroup !== "G");
  const goalies = activeRows.filter((row) => row.posGroup === "G");
  const maxGoalieGp = goalies.reduce(
    (max, row) => Math.max(max, parseNumeric(row.GP) ?? 0),
    0,
  );
  const minGoalieRateGp = Math.max(1, Math.round(maxGoalieGp * 0.25));

  const buildBoard = (
    rows: readonly PlayerTotalStatLine[],
    stat: GSHLLeaderStatKey,
    label: string,
    group: "skater" | "goalie",
  ): GSHLLeaderCategoryBoard<GSHLPlayerLeaderEntry> => {
    const ascending = isAscendingStat(stat);
    const qualified =
      group === "goalie" && (stat === "GAA" || stat === "SVP")
        ? rows.filter((row) => (parseNumeric(row.GP) ?? 0) >= minGoalieRateGp)
        : rows;

    const entries = qualified
      .map((row) => {
        const rawValue = parseNumeric(row[stat]);
        if (rawValue === null) return null;
        if ((stat === "GAA" || stat === "SVP") && rawValue <= 0) return null;
        const player = playerById.get(String(row.playerId));
        const gshlTeamId = row.gshlTeamIds[row.gshlTeamIds.length - 1];
        const gshlTeam = gshlTeamId
          ? teamById.get(String(gshlTeamId))
          : undefined;
        return {
          playerId: String(row.playerId),
          name: player?.fullName ?? `Player ${row.playerId}`,
          nhlTeam: resolvePlayerNhlTeam(row, player),
          gshlTeamName: gshlTeam?.name ?? null,
          gshlTeamAbbr: gshlTeam?.abbr ?? null,
          gshlTeamLogoUrl: gshlTeam?.logoUrl ?? null,
          gp: Math.round(parseNumeric(row.GP) ?? 0),
          value: rawValue,
          formattedValue: formatGSHLLeaderValue(stat, rawValue),
        };
      })
      .filter((entry): entry is GSHLPlayerLeaderEntry => entry !== null)
      .sort((left, right) => {
        const diff = ascending
          ? left.value - right.value
          : right.value - left.value;
        if (diff !== 0) return diff;
        if (right.gp !== left.gp) return right.gp - left.gp;
        return left.name.localeCompare(right.name);
      })
      .slice(0, limit);

    return { stat, label, group, entries };
  };

  return [
    ...SKATER_CATEGORIES.map(({ stat, label }) =>
      buildBoard(skaters, stat, label, "skater"),
    ),
    ...GOALIE_CATEGORIES.map(({ stat, label }) =>
      buildBoard(goalies, stat, label, "goalie"),
    ),
  ];
}

export function buildGSHLTeamLeaderBoards(
  teamStats: readonly TeamSeasonStatLine[],
  teams: readonly GSHLTeam[],
  season: Pick<Season, "usesLegacyTies"> | null,
  limit = 5,
): GSHLLeaderCategoryBoard<GSHLTeamLeaderEntry>[] {
  const teamById = new Map(teams.map((team) => [String(team.id), team]));
  const activeStats = teamStats.filter((row) => (row.GP ?? 0) > 0);

  return TEAM_CATEGORIES.map(({ stat, label }) => {
    const ascending = isAscendingStat(stat);
    const entries = activeStats
      .map((row) => {
        const rawValue = parseNumeric(row[stat]);
        if (rawValue === null) return null;
        if ((stat === "GAA" || stat === "SVP") && rawValue <= 0) return null;
        const team = teamById.get(String(row.gshlTeamId));
        if (!team) return null;
        const record = `${row.teamW ?? 0}-${row.teamL ?? 0}${
          season?.usesLegacyTies ? `-${row.teamT ?? 0}` : ""
        }`;
        return {
          teamId: String(team.id),
          ownerId: team.ownerId ? String(team.ownerId) : null,
          name: team.name ?? team.abbr ?? "Team",
          abbr: team.abbr ?? "",
          logoUrl: team.logoUrl ?? null,
          record,
          value: rawValue,
          formattedValue: formatGSHLLeaderValue(stat, rawValue),
        };
      })
      .filter((entry): entry is GSHLTeamLeaderEntry => entry !== null)
      .sort((left, right) => {
        const diff = ascending
          ? left.value - right.value
          : right.value - left.value;
        if (diff !== 0) return diff;
        return left.name.localeCompare(right.name);
      })
      .slice(0, limit);

    return { stat, label, group: "team" as const, entries };
  });
}

export function formatStatLabel(stat: string): string {
  if (stat === "PM") return "+/−";
  if (stat === "SVP") return "SV%";
  if (stat === "Rating") return "Grade";
  return stat;
}

export function formatPlayerStatValue(
  value: number | null | undefined,
  stat: string,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (stat === "SVP") return value.toFixed(3).replace(/^0/, "");
  if (stat === "GAA") return value.toFixed(2);
  if (stat === "Rating") return value.toFixed(1);
  return Math.round(value).toLocaleString("en-US");
}
