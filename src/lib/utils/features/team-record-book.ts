import { getAwardLabel } from "@gshl-lib/config/awards";
import type {
  AllTimeRosterEntry,
  AllTimeRosterSlot,
  AwardsList as AwardsListType,
  BuildRecordBookAwardRowsOptions,
  BuildRecordBookPlayerRowsOptions,
  BuildRecordBookPlayerRowsResult,
  FranchiseCareerRow,
  FranchiseSeasonRow,
  GSHLTeam,
  TeamSeasonStatLine,
  NHLTeam,
  Player,
  PlayerAward,
  PlayerCareerSplitStatLine,
  PlayerSplitStatLine,
  RecordBookAwardRow,
  RecordBookGroup,
  RecordBookPlayerRow,
  RecordBookStatKey,
  RecordBookSortState,
  RecordBookStatColumn,
  RecordBookStatLine,
  SeasonType as SeasonTypeValue,
} from "@gshl-types";
import { formatNumber, toNumber } from "../core";
import { normalizeIdList } from "../core/ids";
import { AwardsList, PositionGroup, SeasonType } from "../domain/constants";
import {
  findNhlTeamByAbbreviation,
  formatPlayerPositionList,
  getPlayerNhlAbbreviations,
} from "../domain/player";
import { getAllStarSeasonType } from "./season-awards";
import { formatYearRanges } from "./trophy-case";

/** Awards applicable to the selected statistical comparison. */
export function getRecordBookVisibleAwards(
  group: RecordBookGroup,
  seasonType: SeasonTypeValue,
): AwardsListType[] {
  if (seasonType === SeasonType.PLAYOFFS) return [AwardsList.CONN_SMYTHE];
  if (seasonType !== SeasonType.REGULAR_SEASON) return [];
  return [
    AwardsList.FIRST_AS,
    AwardsList.SECOND_AS,
    AwardsList.CROSBY,
    ...(group === "goalie"
      ? [AwardsList.BRODEUR]
      : [AwardsList.LIDSTROM, AwardsList.GRETZKY, AwardsList.OVECHKIN]),
  ];
}

export const ALL_TIME_ROSTER_SLOTS: AllTimeRosterSlot[] = [
  "C",
  "LW",
  "RW",
  "D",
  "D",
  "G",
];

const PLAYER_AWARD_KEYS = new Set<AwardsListType>([
  AwardsList.CROSBY,
  AwardsList.LIDSTROM,
  AwardsList.BRODEUR,
  AwardsList.GRETZKY,
  AwardsList.OVECHKIN,
  AwardsList.CONN_SMYTHE,
  AwardsList.FIRST_AS,
  AwardsList.SECOND_AS,
  AwardsList.PLAYOFF_AS,
]);

/** Only award attribution requires totals. Split-only players need no totals. */
export function recordBookAwardPlayerIds(
  awards: readonly Pick<PlayerAward, "playerId" | "seasonId" | "award">[],
  teams: readonly Pick<GSHLTeam, "id" | "seasonId">[],
  ownerTeamIds: ReadonlySet<string>,
) {
  const seasons = new Set(
    teams
      .filter((team) => ownerTeamIds.has(String(team.id)))
      .map((team) => String(team.seasonId)),
  );
  return [
    ...new Set(
      awards
        .filter(
          (award) =>
            seasons.has(String(award.seasonId)) &&
            PLAYER_AWARD_KEYS.has(String(award.award) as AwardsListType),
        )
        .map((award) => String(award.playerId)),
    ),
  ];
}

const ALL_STAR_AWARD_KEYS = new Set<AwardsListType>([
  AwardsList.FIRST_AS,
  AwardsList.SECOND_AS,
  AwardsList.PLAYOFF_AS,
]);

const RECORD_BOOK_SEASON_TYPES = new Set<SeasonTypeValue>([
  SeasonType.REGULAR_SEASON,
  SeasonType.PLAYOFFS,
  SeasonType.LOSERS_TOURNAMENT,
]);

export function getRecordBookAwardSeasonType(
  awardKey: AwardsListType,
): SeasonTypeValue {
  if (awardKey === AwardsList.CONN_SMYTHE) return SeasonType.PLAYOFFS;
  if (ALL_STAR_AWARD_KEYS.has(awardKey)) {
    return getAllStarSeasonType(awardKey) ?? SeasonType.REGULAR_SEASON;
  }
  return SeasonType.REGULAR_SEASON;
}

const TOTAL_FIELDS: Array<keyof Omit<RecordBookStatLine, "GAA" | "SVP">> = [
  "days",
  "GP",
  "GS",
  "G",
  "A",
  "P",
  "PM",
  "PIM",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "SV",
  "SA",
  "SO",
  "TOI",
];

export const RECORD_BOOK_SKATER_COLUMNS: RecordBookStatColumn[] = [
  { key: "days", label: "D", title: "Game days" },
  { key: "GP", label: "GP", title: "Games played" },
  { key: "G", label: "G", title: "Goals" },
  { key: "A", label: "A", title: "Assists" },
  { key: "P", label: "P", title: "Points" },
  { key: "PM", label: "+/-", title: "Plus/minus" },
  { key: "PIM", label: "PIM", title: "Penalty minutes" },
  { key: "PPP", label: "PPP", title: "Power-play points" },
  { key: "SOG", label: "SOG", title: "Shots on goal" },
  { key: "HIT", label: "HIT", title: "Hits" },
  { key: "BLK", label: "BLK", title: "Blocks" },
];

export const RECORD_BOOK_GOALIE_COLUMNS: RecordBookStatColumn[] = [
  { key: "days", label: "D", title: "Game days" },
  { key: "GP", label: "GP", title: "Games played" },
  { key: "GS", label: "GS", title: "Games started" },
  { key: "W", label: "W", title: "Wins" },
  { key: "GA", label: "GA", title: "Goals against" },
  { key: "GAA", label: "GAA", title: "Goals-against average", precision: 2 },
  { key: "SV", label: "SV", title: "Saves" },
  { key: "SA", label: "SA", title: "Shots against" },
  { key: "SVP", label: "SV%", title: "Save percentage", precision: 3 },
  { key: "SO", label: "SO", title: "Shutouts" },
  { key: "TOI", label: "TOI", title: "Time on ice", precision: 1 },
];

const RECORD_BOOK_PRIORITY_COLUMN_KEYS: Record<
  RecordBookGroup,
  RecordBookStatKey[]
> = {
  skater: ["GP", "G", "A", "P"],
  goalie: ["GP", "W", "GAA", "SVP"],
};

/**
 * Keeps the most decision-useful record-book stats visible on narrow screens.
 * The complete column set remains available in each card's disclosure.
 */
export function getRecordBookPriorityColumns(
  group: RecordBookGroup,
  columns: RecordBookStatColumn[],
): RecordBookStatColumn[] {
  const columnsByKey = new Map(columns.map((column) => [column.key, column]));
  return RECORD_BOOK_PRIORITY_COLUMN_KEYS[group].flatMap((key) => {
    const column = columnsByKey.get(key);
    return column ? [column] : [];
  });
}

function isRecordBookSeasonType(value: string): value is SeasonTypeValue {
  return RECORD_BOOK_SEASON_TYPES.has(value as SeasonTypeValue);
}

function createEmptyStatLine(): RecordBookStatLine {
  return {
    days: 0,
    GP: 0,
    GS: 0,
    G: 0,
    A: 0,
    P: 0,
    PM: 0,
    PIM: 0,
    PPP: 0,
    SOG: 0,
    HIT: 0,
    BLK: 0,
    W: 0,
    GA: 0,
    SV: 0,
    SA: 0,
    SO: 0,
    TOI: 0,
    GAA: null,
    SVP: null,
  };
}

function hasCountedStatValue(value: Parameters<typeof toNumber>[0]): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    const normalizedValue = value.trim();
    return (
      normalizedValue.length > 0 &&
      Number.isFinite(Number.parseFloat(normalizedValue))
    );
  }
  return false;
}

function addStats(
  target: RecordBookStatLine & { notCountedStats?: Set<RecordBookStatKey> },
  source: PlayerCareerSplitStatLine | PlayerSplitStatLine,
): void {
  for (const field of TOTAL_FIELDS) {
    const value = source[field];
    if (!hasCountedStatValue(value)) continue;
    target[field] += toNumber(value, 0);
    target.notCountedStats?.delete(field);
  }
}

function finalizeRates<
  T extends RecordBookStatLine & { notCountedStats?: Set<RecordBookStatKey> },
>(row: T): T {
  const notCountedStats = row.notCountedStats ?? new Set<RecordBookStatKey>();
  const GAA = row.TOI > 0 ? (row.GA / row.TOI) * 60 : null;
  const SVP = row.SA > 0 ? row.SV / row.SA : null;

  if (GAA == null) notCountedStats.add("GAA");
  else notCountedStats.delete("GAA");
  if (SVP == null) notCountedStats.add("SVP");
  else notCountedStats.delete("SVP");

  return {
    ...row,
    GAA,
    SVP,
    notCountedStats,
  };
}

function getStatLine(
  row: RecordBookStatLine & { notCountedStats?: Set<RecordBookStatKey> },
): RecordBookStatLine & { notCountedStats: Set<RecordBookStatKey> } {
  const notCountedStats = new Set(row.notCountedStats);
  // Historical seasons may omit P even when goals and assists were recorded.
  if (notCountedStats.has("G") && notCountedStats.has("A")) {
    notCountedStats.add("P");
  } else {
    notCountedStats.delete("P");
  }
  return {
    notCountedStats,
    days: row.days,
    GP: row.GP,
    GS: row.GS,
    G: row.G,
    A: row.A,
    P: row.G + row.A,
    PM: row.PM,
    PIM: row.PIM,
    PPP: row.PPP,
    SOG: row.SOG,
    HIT: row.HIT,
    BLK: row.BLK,
    W: row.W,
    GA: row.GA,
    SV: row.SV,
    SA: row.SA,
    SO: row.SO,
    TOI: row.TOI,
    GAA: row.GAA,
    SVP: row.SVP,
  };
}

function incrementAwardCount(
  countsByKey: Map<string, Partial<Record<AwardsListType, number>>>,
  key: string,
  award: AwardsListType,
): void {
  const counts = countsByKey.get(key) ?? {};
  counts[award] = (counts[award] ?? 0) + 1;
  countsByKey.set(key, counts);
}

function buildRecordBookAwardCountMaps(awardRows: RecordBookAwardRow[]) {
  const careerCounts = new Map<
    string,
    Partial<Record<AwardsListType, number>>
  >();
  const seasonCounts = new Map<
    string,
    Partial<Record<AwardsListType, number>>
  >();

  for (const row of awardRows) {
    incrementAwardCount(
      careerCounts,
      `${row.playerId}|${row.seasonType}`,
      row.award,
    );
    incrementAwardCount(
      seasonCounts,
      `${row.playerId}|${row.seasonId}|${row.seasonType}`,
      row.award,
    );
  }

  return { careerCounts, seasonCounts };
}

function compareYears(left: number | string, right: number | string): number {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }
  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
  });
}

/**
 * Returns the display label for a player award.
 */
export function getPlayerAwardLabel(awardKey: AwardsListType): string {
  if (awardKey === AwardsList.FIRST_AS) return "First Team All-Star";
  if (awardKey === AwardsList.SECOND_AS) return "Second Team All-Star";
  if (awardKey === AwardsList.PLAYOFF_AS) return "Playoff All-Star";
  return getAwardLabel(awardKey);
}

/**
 * Returns a compact player position list with a row-level fallback.
 */
export function getPlayerPositions(
  player: Player | undefined,
  fallbackPositions: string[],
): string {
  const positions =
    fallbackPositions.length > 0 ? fallbackPositions : player?.nhlPos;
  return formatPlayerPositionList(
    Array.isArray(positions) ? positions : String(positions ?? ""),
  );
}

/**
 * Resolves the player's NHL team while preserving historical row data.
 */
export function getNhlTeamForPlayer(
  nhlTeamsByAbbr: Map<string, NHLTeam>,
  player: Player | undefined,
  fallbackAbbr: string | string[],
  preferFallback = false,
): NHLTeam | undefined {
  return getNhlTeamsForPlayer(
    nhlTeamsByAbbr,
    player,
    fallbackAbbr,
    preferFallback,
  )[0];
}

/**
 * Resolves every NHL team captured by a stat row before using live player data.
 */
export function getNhlTeamsForPlayer(
  nhlTeamsByAbbr: Map<string, NHLTeam>,
  player: Player | undefined,
  historicalValue: string | string[],
  preferHistorical = true,
): NHLTeam[] {
  const historicalAbbreviations = getPlayerNhlAbbreviations(historicalValue);
  const currentAbbreviations = getPlayerNhlAbbreviations(player?.nhlTeam);
  const abbreviations = preferHistorical
    ? historicalAbbreviations.length > 0
      ? historicalAbbreviations
      : currentAbbreviations
    : currentAbbreviations.length > 0
      ? currentAbbreviations
      : historicalAbbreviations;

  const catalog = Array.from(nhlTeamsByAbbr.values());
  return abbreviations
    .map((abbreviation) => findNhlTeamByAbbreviation(catalog, abbreviation))
    .filter((team): team is NHLTeam => Boolean(team));
}

/**
 * Returns every historical team id owned by the selected owner.
 */
export function getOwnerTeamIds(
  allTeams: ReadonlyArray<Pick<GSHLTeam, "id" | "ownerId">>,
  currentTeam: Pick<GSHLTeam, "ownerId">,
): Set<string> {
  const ownerId = String(currentTeam.ownerId ?? "");
  if (!ownerId) return new Set<string>();

  return new Set(
    allTeams
      .filter((team) => String(team.ownerId ?? "") === ownerId)
      .map((team) => String(team.id)),
  );
}

/**
 * Aggregates owner career split rows by player and season stage.
 */
export function buildFranchiseCareerRows(
  careerSplits: PlayerCareerSplitStatLine[],
  ownerTeamIds: Set<string>,
): FranchiseCareerRow[] {
  const grouped = new Map<string, FranchiseCareerRow>();

  for (const row of careerSplits) {
    const teamId = String(row.gshlTeamId ?? "");
    const seasonType = String(row.seasonType ?? "");
    const playerId = String(row.playerId ?? "");

    if (
      !ownerTeamIds.has(teamId) ||
      !playerId ||
      !isRecordBookSeasonType(seasonType)
    ) {
      continue;
    }

    const key = `${playerId}|${seasonType}`;
    const existing = grouped.get(key) ?? {
      playerId,
      seasonType,
      posGroup: String(row.posGroup ?? ""),
      nhlPos: normalizeIdList(row.nhlPos),
      nhlTeams: getPlayerNhlAbbreviations(row.nhlTeam),
      ...createEmptyStatLine(),
      notCountedStats: new Set<RecordBookStatKey>(TOTAL_FIELDS),
    };

    if (!grouped.has(key)) grouped.set(key, existing);
    if (!existing.posGroup && row.posGroup) {
      existing.posGroup = String(row.posGroup);
    }
    for (const position of normalizeIdList(row.nhlPos)) {
      if (!existing.nhlPos.includes(position)) existing.nhlPos.push(position);
    }
    for (const nhlTeam of getPlayerNhlAbbreviations(row.nhlTeam)) {
      if (!existing.nhlTeams.includes(nhlTeam)) existing.nhlTeams.push(nhlTeam);
    }
    addStats(existing, row);
  }

  return Array.from(grouped.values()).map(finalizeRates);
}

function getRosterSlotCandidates(
  rows: FranchiseCareerRow[],
  playersById: Map<string, Player>,
  slot: AllTimeRosterSlot,
): FranchiseCareerRow[] {
  const eligibleRows = rows.filter((row) => {
    const player = playersById.get(row.playerId);
    const positions = new Set([
      ...row.nhlPos.map(String),
      ...(player?.nhlPos ?? []).map(String),
    ]);

    if (slot === "G") {
      return row.posGroup === PositionGroup.G || positions.has("G");
    }
    if (slot === "D") {
      return row.posGroup === PositionGroup.D || positions.has("D");
    }

    return (
      row.posGroup !== PositionGroup.G &&
      row.posGroup !== PositionGroup.D &&
      (positions.has(slot) ||
        row.posGroup === PositionGroup.F ||
        positions.size === 0)
    );
  });

  const exactRows = eligibleRows.filter((row) => {
    const player = playersById.get(row.playerId);
    return new Set([
      ...row.nhlPos.map(String),
      ...(player?.nhlPos ?? []).map(String),
    ]).has(slot);
  });

  return exactRows.length > 0 ? exactRows : eligibleRows;
}

function compareRosterRows(
  left: FranchiseCareerRow,
  right: FranchiseCareerRow,
  slot: AllTimeRosterSlot,
  playersById: Map<string, Player>,
): number {
  const leftPrimary = slot === "G" ? left.W : left.P;
  const rightPrimary = slot === "G" ? right.W : right.P;
  if (rightPrimary !== leftPrimary) return rightPrimary - leftPrimary;

  if (slot === "G") {
    const leftSavePercentage = left.SVP ?? -Infinity;
    const rightSavePercentage = right.SVP ?? -Infinity;
    if (rightSavePercentage !== leftSavePercentage) {
      return rightSavePercentage - leftSavePercentage;
    }
    if (right.SO !== left.SO) return right.SO - left.SO;
    if (right.GP !== left.GP) return right.GP - left.GP;
  } else {
    if (right.G !== left.G) return right.G - left.G;
    if (right.A !== left.A) return right.A - left.A;
    if (right.GP !== left.GP) return right.GP - left.GP;
  }

  const leftName = playersById.get(left.playerId)?.fullName ?? left.playerId;
  const rightName = playersById.get(right.playerId)?.fullName ?? right.playerId;
  return leftName.localeCompare(rightName);
}

/**
 * Builds the franchise's all-time lineup from regular-season career rows.
 */
export function buildAllTimeFranchiseRoster(
  rows: FranchiseCareerRow[],
  playersById: Map<string, Player>,
  nhlTeamsByAbbr: Map<string, NHLTeam>,
): AllTimeRosterEntry[] {
  const regularSeasonRows = rows.filter(
    (row) => row.seasonType === SeasonType.REGULAR_SEASON,
  );
  const selectedPlayerIds = new Set<string>();

  return ALL_TIME_ROSTER_SLOTS.map((slot) => {
    const candidates = getRosterSlotCandidates(
      regularSeasonRows,
      playersById,
      slot,
    )
      .filter((row) => !selectedPlayerIds.has(row.playerId))
      .sort((left, right) => compareRosterRows(left, right, slot, playersById));
    const row = candidates[0];

    if (!row) return null;
    selectedPlayerIds.add(row.playerId);

    const player = playersById.get(row.playerId);
    return {
      slot,
      playerId: row.playerId,
      playerName: player?.fullName ?? `Player ${row.playerId}`,
      nhlTeam: getNhlTeamForPlayer(nhlTeamsByAbbr, player, row.nhlTeams, true),
      positions: getPlayerPositions(player, row.nhlPos),
      row,
    } satisfies AllTimeRosterEntry;
  }).filter((entry): entry is AllTimeRosterEntry => entry !== null);
}

/**
 * Aggregates owner season split rows by player, year, and season stage.
 */
export function buildFranchiseSeasonRows(
  seasonSplits: PlayerSplitStatLine[],
  ownerTeamIds: Set<string>,
  seasonsById: Map<string, number>,
): FranchiseSeasonRow[] {
  const grouped = new Map<string, FranchiseSeasonRow>();

  for (const row of seasonSplits) {
    const teamId = String(row.gshlTeamId ?? "");
    const seasonId = String(row.seasonId ?? "");
    const seasonType = String(row.seasonType ?? "");
    const playerId = String(row.playerId ?? "");

    if (
      !ownerTeamIds.has(teamId) ||
      !seasonId ||
      !playerId ||
      !isRecordBookSeasonType(seasonType)
    ) {
      continue;
    }

    const key = `${playerId}|${seasonId}|${seasonType}`;
    const existing = grouped.get(key) ?? {
      playerId,
      seasonId,
      seasonYear: seasonsById.get(seasonId) ?? seasonId,
      seasonType,
      posGroup: String(row.posGroup ?? ""),
      nhlPos: normalizeIdList(row.nhlPos),
      nhlTeams: getPlayerNhlAbbreviations(row.nhlTeam),
      ...createEmptyStatLine(),
      notCountedStats: new Set<RecordBookStatKey>(TOTAL_FIELDS),
    };

    if (!grouped.has(key)) grouped.set(key, existing);
    if (!existing.posGroup && row.posGroup) {
      existing.posGroup = String(row.posGroup);
    }
    for (const position of normalizeIdList(row.nhlPos)) {
      if (!existing.nhlPos.includes(position)) existing.nhlPos.push(position);
    }
    for (const nhlTeam of getPlayerNhlAbbreviations(row.nhlTeam)) {
      if (!existing.nhlTeams.includes(nhlTeam)) existing.nhlTeams.push(nhlTeam);
    }
    addStats(existing, row);
  }

  return Array.from(grouped.values()).map(finalizeRates);
}

/**
 * Builds display-ready career and by-season player history rows.
 */
export function buildRecordBookPlayerRows(
  options: BuildRecordBookPlayerRowsOptions,
): BuildRecordBookPlayerRowsResult {
  const {
    awardRows,
    careerSplits,
    cupSeasonIds = new Set<string>(),
    seasons = [],
    ownerTeamIds,
    nhlTeamsByAbbr,
    playersById,
    seasonSplits,
    seasonsById,
  } = options;
  const ownerSeasonRows = buildFranchiseSeasonRows(
    seasonSplits,
    ownerTeamIds,
    seasonsById,
  );
  const { careerCounts, seasonCounts } =
    buildRecordBookAwardCountMaps(awardRows);
  const seasonDayCounts = new Map(
    seasons.map((season) => [
      String(season.id),
      (Date.parse(season.endDate) - Date.parse(season.startDate)) / 86_400_000 +
        1,
    ]),
  );
  // Roster days span all stages; Cup eligibility does not depend on the
  // currently selected stats. Use the existing splits, never daily-row reads.
  const cupParticipation = new Map<
    string,
    { playerId: string; seasonId: string; days: number; playoffGames: number }
  >();
  for (const row of ownerSeasonRows) {
    if (!cupSeasonIds.has(row.seasonId)) continue;
    const key = `${row.playerId}|${row.seasonId}`;
    const participation = cupParticipation.get(key) ?? {
      playerId: row.playerId,
      seasonId: row.seasonId,
      days: 0,
      playoffGames: 0,
    };
    participation.days += row.days;
    if (row.seasonType === SeasonType.PLAYOFFS) {
      participation.playoffGames += row.GP;
    }
    cupParticipation.set(key, participation);
  }
  const cupSeasonsByPlayer = new Map<string, Set<string>>();
  for (const participation of cupParticipation.values()) {
    const seasonDays = seasonDayCounts.get(participation.seasonId) ?? 0;
    if (
      participation.playoffGames < 1 &&
      !(
        Number.isFinite(seasonDays) &&
        seasonDays > 0 &&
        participation.days * 3 > seasonDays * 2
      )
    )
      continue;
    const cupSeasons =
      cupSeasonsByPlayer.get(participation.playerId) ?? new Set<string>();
    cupSeasons.add(participation.seasonId);
    cupSeasonsByPlayer.set(participation.playerId, cupSeasons);
  }
  const seasonsByPlayerStage = new Map<string, FranchiseSeasonRow[]>();

  for (const row of ownerSeasonRows) {
    const key = `${row.playerId}|${row.seasonType}`;
    const rows = seasonsByPlayerStage.get(key) ?? [];
    rows.push(row);
    seasonsByPlayerStage.set(key, rows);
  }

  const seasonRows = ownerSeasonRows.map((row): RecordBookPlayerRow => {
    const player = playersById.get(row.playerId);
    return {
      id: `${row.playerId}|${row.seasonId}|${row.seasonType}`,
      playerId: row.playerId,
      playerName: player?.fullName ?? `Player ${row.playerId}`,
      nhlTeams: getNhlTeamsForPlayer(
        nhlTeamsByAbbr,
        player,
        row.nhlTeams,
        true,
      ),
      positions: getPlayerPositions(player, row.nhlPos),
      positionGroup: String(player?.posGroup ?? row.posGroup),
      seasonType: row.seasonType,
      seasonId: row.seasonId,
      seasonYear: row.seasonYear,
      seasonCount: 1,
      yearsLabel: formatYearRanges([row.seasonYear], true),
      firstSeason: row.seasonYear,
      lastSeason: row.seasonYear,
      ...getStatLine(row),
      awardCounts:
        seasonCounts.get(`${row.playerId}|${row.seasonId}|${row.seasonType}`) ??
        {},
      cupCount: cupSeasonsByPlayer.get(row.playerId)?.has(row.seasonId) ? 1 : 0,
    };
  });

  const careerRows = buildFranchiseCareerRows(careerSplits, ownerTeamIds).map(
    (row): RecordBookPlayerRow => {
      const player = playersById.get(row.playerId);
      const playerSeasons =
        seasonsByPlayerStage.get(`${row.playerId}|${row.seasonType}`) ?? [];
      const years = [
        ...new Set(playerSeasons.map((season) => season.seasonYear)),
      ].sort(compareYears);

      return {
        id: `${row.playerId}|career|${row.seasonType}`,
        playerId: row.playerId,
        playerName: player?.fullName ?? `Player ${row.playerId}`,
        nhlTeams: getNhlTeamsForPlayer(
          nhlTeamsByAbbr,
          player,
          row.nhlTeams,
          true,
        ),
        positions: getPlayerPositions(player, row.nhlPos),
        positionGroup: String(player?.posGroup ?? row.posGroup),
        seasonType: row.seasonType,
        seasonCount: years.length,
        yearsLabel: formatYearRanges(years, true),
        firstSeason: years.at(0),
        lastSeason: years.at(-1),
        ...getStatLine(row),
        awardCounts:
          careerCounts.get(`${row.playerId}|${row.seasonType}`) ?? {},
        cupCount: cupSeasonsByPlayer.get(row.playerId)?.size ?? 0,
      };
    },
  );

  return { careerRows, seasonRows };
}

function playerAwardBelongsToOwner(
  award: PlayerAward,
  teamId: string,
  playerTotals: BuildRecordBookAwardRowsOptions["playerTotals"],
): boolean {
  const awardKey = String(award.award) as AwardsListType;
  const seasonType = getRecordBookAwardSeasonType(awardKey);

  return playerTotals.some(
    (row) =>
      String(row.playerId) === String(award.playerId) &&
      String(row.seasonId) === String(award.seasonId) &&
      String(row.seasonType) === String(seasonType) &&
      normalizeIdList(row.gshlTeamIds).includes(teamId),
  );
}

/**
 * Builds one row for every player award won while attached to the owner.
 */
export function buildRecordBookAwardRows({
  allTeams,
  currentTeam,
  nhlTeamsByAbbr,
  playerAwards,
  playerTotals,
  playersById,
  seasonsById,
}: BuildRecordBookAwardRowsOptions): RecordBookAwardRow[] {
  const teamIdBySeason = new Map(
    allTeams
      .filter((team) => String(team.ownerId) === String(currentTeam.ownerId))
      .map((team) => [String(team.seasonId), String(team.id)]),
  );

  return playerAwards
    .flatMap((award): RecordBookAwardRow[] => {
      const awardKey = String(award.award) as AwardsListType;
      const seasonId = String(award.seasonId);
      const teamId = teamIdBySeason.get(seasonId);
      if (
        !teamId ||
        !PLAYER_AWARD_KEYS.has(awardKey) ||
        !playerAwardBelongsToOwner(award, teamId, playerTotals)
      ) {
        return [];
      }

      const playerId = String(award.playerId);
      const player = playersById.get(playerId);
      const historicalTotal = playerTotals.find(
        (row) =>
          String(row.playerId) === playerId &&
          String(row.seasonId) === seasonId &&
          normalizeIdList(row.gshlTeamIds).includes(teamId),
      );

      return [
        {
          id: String(award.id),
          playerId,
          playerName: player?.fullName ?? `Player ${playerId}`,
          nhlTeam: getNhlTeamForPlayer(
            nhlTeamsByAbbr,
            player,
            historicalTotal?.nhlTeam ?? "",
            true,
          ),
          positions: getPlayerPositions(
            player,
            normalizeIdList(historicalTotal?.nhlPos),
          ),
          seasonId,
          seasonYear: seasonsById.get(seasonId) ?? seasonId,
          seasonType: getRecordBookAwardSeasonType(awardKey),
          award: awardKey,
          awardLabel: getPlayerAwardLabel(awardKey),
        },
      ];
    })
    .sort(
      (left, right) =>
        compareYears(right.seasonYear, left.seasonYear) ||
        left.awardLabel.localeCompare(right.awardLabel) ||
        left.playerName.localeCompare(right.playerName),
    );
}

function compareSortValues(
  left: number | string | null | undefined,
  right: number | string | null | undefined,
  direction: RecordBookSortState["direction"],
): number {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  let delta: number;
  if (typeof left === "number" && typeof right === "number") {
    delta = left - right;
  } else {
    delta = String(left).localeCompare(String(right), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  }
  return direction === "asc" ? delta : -delta;
}

/**
 * Sorts player history rows without mutating hook output.
 */
export function sortRecordBookPlayerRows(
  rows: RecordBookPlayerRow[],
  sort: RecordBookSortState,
): RecordBookPlayerRow[] {
  return rows.slice().sort((left, right) => {
    const delta = compareSortValues(
      left[sort.key],
      right[sort.key],
      sort.direction,
    );
    if (delta !== 0) return delta;
    return left.playerName.localeCompare(right.playerName);
  });
}

/**
 * Formats a record-book statistic for the compact table.
 */
export function formatRecordBookStat(
  row: RecordBookPlayerRow,
  column: RecordBookStatColumn,
): string {
  if (row.notCountedStats?.has(column.key)) return "-";
  const value = row[column.key];
  if (value == null) return "-";
  return formatNumber(value, column.precision ?? 0);
}

/** Rank only reported values. Imported stat fields may contain numeric strings or blanks. */
export function teamRecordBoards(
  rows: readonly {
    gp: number;
    season: { id: string; name: string };
    stats?: Partial<TeamSeasonStatLine>;
  }[],
) {
  const categories = [
    [
      "Scoring",
      [
        ["P", "Points"],
        ["G", "Goals"],
        ["A", "Assists"],
        ["PPP", "Power-play points"],
        ["SOG", "Shots"],
      ],
    ],
    [
      "Physical play",
      [
        ["HIT", "Hits"],
        ["BLK", "Blocks"],
        ["PIM", "Penalty minutes"],
        ["PM", "Plus/minus"],
      ],
    ],
    [
      "Goaltending",
      [
        ["W", "Goalie wins"],
        ["SV", "Saves"],
        ["SO", "Shutouts"],
        ["SVP", "Save percentage"],
        ["GAA", "Goals against average"],
      ],
    ],
  ] as const;
  return categories
    .map(([title, fields]) => ({
      title,
      records: fields.flatMap(([key, label]) => {
        const rate = key === "SVP" || key === "GAA";
        const format = (n: number) =>
          rate ? n.toFixed(key === "SVP" ? 3 : 2) : n.toLocaleString("en-CA");
        const ranked = rows
          .flatMap(({ gp, stats, season }) => {
            const raw = stats?.[key];
            if (
              !gp ||
              raw == null ||
              !String(raw).trim() ||
              !Number.isFinite(Number(raw))
            )
              return [];
            if (rate && !(Number(stats?.SA) > 0)) return [];
            const value = Number(raw);
            return [{ season, value, text: format(value) }];
          })
          .sort((a, b) =>
            key === "GAA" ? a.value - b.value : b.value - a.value,
          );
        const first = ranked[0];
        if (!first) return [];
        return [
          {
            label,
            key,
            ranked,
            best: first.text,
            years: ranked
              .filter((r) => r.value === first.value)
              .map((r) => r.season.name)
              .join(", "),
            total: rate
              ? null
              : format(ranked.reduce((sum, r) => sum + r.value, 0)),
          },
        ];
      }),
    }))
    .filter((group) => group.records.length > 0);
}
