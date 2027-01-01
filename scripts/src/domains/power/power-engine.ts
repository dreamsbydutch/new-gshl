import { withArchivedTeamDays } from "../../integrations/ranking/team-publication";
import { leagueDay } from "../../../../src/lib/utils/core/league-day";
import path from "node:path";
import vm from "node:vm";
import { createPowerPublisher } from "./team-power";
import { readRuntimeSource } from "../ranking/runtime-source";
import { fileURLToPath } from "node:url";
import type { DatabaseRecord } from "@gshl-lib/data/records";
import {
  fetchModel,
  fetchSeasonModel,
  fetchSeasonDraftPicks,
} from "@gshl-lib/data/convex-store";
import { SeasonType } from "@gshl-lib/types/enums";
import { weeklyCategoryStrength } from "../../runtime/power-category-strength";
import { buildWeeklyTalentSnapshots } from "../../runtime/weekly-roster-talent";
import {
  buildPreseasonStandingsProjections,
  seasonCategories,
} from "../../runtime/preseason-projection";

const CURRENT_FILE_DIR = path.dirname(fileURLToPath(import.meta.url));
const POWER_ENGINE_FILE = path.resolve(
  CURRENT_FILE_DIR,
  "../../runtime/PowerRankingsAlgo.js",
);

type PowerRankingsAlgoApi = {
  updatePowerRankingsForSeason: (
    seasonId: string,
    options?: Record<string, unknown>,
  ) => PowerRankingEngineResult;
};

type PowerRankingsContext = vm.Context & {
  LeagueRuntime: {
    publishWeek?: ReturnType<typeof createPowerPublisher>["publishWeek"];
    preseasonProjections: ReturnType<typeof buildPreseasonStandingsProjections>;
  };
  PowerRankingsAlgo?: PowerRankingsAlgoApi;
};

export type PowerRankingRunOptions = {
  weekTypes?: string[] | null;
  seasonType?: string | null;
  dryRun?: boolean;
  logToConsole?: boolean;
  returnRows?: boolean;
  todayDate?: string;
  afterWeekId?: string | undefined;
  reads?: PowerReads;
  inputOverrides?: PowerRankingInputOverrides;
};

export type PowerRankingInputOverrides = {
  /** Complete inputs already loaded by a full team rating rebuild. */
  rebuild?: {
    seasons: DatabaseRecord[];
    weeks: DatabaseRecord[];
    playerDays: DatabaseRecord[];
    teamWeeks: DatabaseRecord[];
  };
  playerWeeks?: DatabaseRecord[];
  playerDays?: DatabaseRecord[];
  teamWeeks?: DatabaseRecord[];
};

export type PowerRankingFixtureData = {
  seasons: DatabaseRecord[];
  weeks: DatabaseRecord[];
  teams: DatabaseRecord[];
  franchises: DatabaseRecord[];
  teamAwards?: DatabaseRecord[];
  players?: DatabaseRecord[];
  playerDays?: DatabaseRecord[];
  playerWeeks?: DatabaseRecord[];
  playerNhlRows?: DatabaseRecord[];
  draftPicks?: DatabaseRecord[];
  matchups?: DatabaseRecord[];
  teamWeeks?: DatabaseRecord[];
  teamSeasons?: DatabaseRecord[];
};

export type PowerRankingEngineResult = {
  source?: { matchups: DatabaseRecord[] };
  updatedWeekRows: number;
  updatedSeasonRows: number;
  updatedMatchupRows: number;
  dryRun: boolean;
  weekUpdates?: DatabaseRecord[] | undefined;
  seasonUpdates?: DatabaseRecord[] | undefined;
  matchupUpdates?: DatabaseRecord[] | undefined;
};

type ModelCache = Map<string, DatabaseRecord[]>;

let engineSourcePromise: Promise<string> | null = null;

function toNumber(value: unknown): number {
  if (value === "" || value === null || value === undefined) return NaN;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : NaN;
}

function normalizeSeasonId(value: unknown, context: string): string {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    throw new Error(`[power-engine] ${context} requires a season id.`);
  }
  return normalized;
}

function formatDateOnly(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  const text = String(value ?? "").trim();
  if (!text) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function cloneRows(rows: DatabaseRecord[]): DatabaseRecord[] {
  return rows.map((row) => ({ ...row }));
}

async function readPowerEngineSource(): Promise<string> {
  engineSourcePromise ??= readRuntimeSource("../PowerRankingsAlgo.js");
  return engineSourcePromise;
}

function mergeTeamWeekRows(
  rows: DatabaseRecord[],
  replacement: DatabaseRecord[] | undefined,
): DatabaseRecord[] {
  if (!replacement) return rows;
  const rowByKey = new Map(
    cloneRows(rows).map((row) => [
      `${String(row.seasonId ?? "")}|${String(row.weekId ?? "")}|${String(row.gshlTeamId ?? "")}`,
      row,
    ]),
  );
  for (const row of cloneRows(replacement)) {
    const key = `${String(row.seasonId ?? "")}|${String(row.weekId ?? "")}|${String(row.gshlTeamId ?? "")}`;
    rowByKey.set(key, { ...(rowByKey.get(key) ?? {}), ...row });
  }
  return Array.from(rowByKey.values());
}

function sortSeasonsChronologically(
  seasons: DatabaseRecord[],
): DatabaseRecord[] {
  return [...seasons].sort((left, right) => {
    const leftYear = Number(
      left.seasonYear ?? left.year ?? left.season ?? Number.NaN,
    );
    const rightYear = Number(
      right.seasonYear ?? right.year ?? right.season ?? Number.NaN,
    );
    if (
      Number.isFinite(leftYear) &&
      Number.isFinite(rightYear) &&
      leftYear !== rightYear
    ) {
      return leftYear - rightYear;
    }
    const dateDifference = String(left.startDate ?? "").localeCompare(
      String(right.startDate ?? ""),
    );
    if (dateDifference) return dateDifference;
    return String(left.id ?? "").localeCompare(String(right.id ?? ""));
  });
}

/** One command invocation owns the cache. Never reuse it across runs. */
export function createPowerReads(seasons?: DatabaseRecord[]) {
  const pages = new Map<string, Promise<DatabaseRecord[]>>();
  function once(key: string, load: () => Promise<DatabaseRecord[]>) {
    const existing = pages.get(key);
    if (existing) return existing;
    const rows = load();
    pages.set(key, rows);
    return rows;
  }
  return {
    global: (model: "Season" | "Franchise" | "TeamAward") =>
      once(model, () =>
        model === "Season" && seasons
          ? Promise.resolve(seasons)
          : fetchModel<DatabaseRecord>(model),
      ),
    season: (
      model: Parameters<typeof fetchSeasonModel>[0],
      id: string,
      replay = false,
    ) =>
      pages.get([model, id, true].join("|")) ??
      once([model, id, replay].join("|"), () =>
        fetchSeasonModel<DatabaseRecord>(model, id, replay),
      ),
  };
}
type PowerReads = ReturnType<typeof createPowerReads>;

async function fetchSeasonHistory(
  reads: PowerReads,
  model: Parameters<typeof fetchSeasonModel<DatabaseRecord>>[0],
  seasonIds: string[],
  replayId?: string,
): Promise<DatabaseRecord[]> {
  const rows: DatabaseRecord[] = [];
  for (const historicalSeasonId of seasonIds) {
    rows.push(
      ...(await reads.season(
        model,
        historicalSeasonId,
        historicalSeasonId === replayId,
      )),
    );
  }
  return rows;
}

async function loadModelCache(
  seasonId: string,
  inputOverrides: PowerRankingInputOverrides = {},
  reads = createPowerReads(),
): Promise<ModelCache> {
  const rebuild = inputOverrides.rebuild;
  const seasons = rebuild?.seasons ?? (await reads.global("Season"));
  const orderedSeasons = sortSeasonsChronologically(seasons);
  const targetSeasonIndex = orderedSeasons.findIndex(
    (season) =>
      String(season.id ?? "") === seasonId ||
      String(season.legacyId ?? "") === seasonId,
  );
  const replaySeasons =
    targetSeasonIndex >= 0
      ? orderedSeasons.slice(0, targetSeasonIndex + 1)
      : [{ id: seasonId }];
  const replaySeasonIds = replaySeasons
    .map((season) => String(season.id ?? ""))
    .filter(Boolean);
  const priorSeasonIds = replaySeasonIds.filter((id) => id !== seasonId);
  const [
    weeks,
    teams,
    franchises,
    teamAwards,
    playerDays,
    playerNhlRows,
    matchups,
    teamWeeks,
    draftPicks,
    teamSeasons,
  ] = await Promise.all([
    rebuild
      ? rebuild.weeks.filter((w) =>
          replaySeasonIds.includes(String(w.seasonId)),
        )
      : fetchSeasonHistory(reads, "Week", replaySeasonIds),
    fetchSeasonHistory(reads, "Team", replaySeasonIds),
    reads.global("Franchise"),
    reads.global("TeamAward"),
    rebuild?.playerDays ??
      inputOverrides.playerDays ??
      fetchSeasonModel<DatabaseRecord>("PlayerDayStatLine", seasonId),
    fetchSeasonHistory(reads, "PlayerNHLStatLine", replaySeasonIds.slice(-4)),
    fetchSeasonHistory(reads, "Matchup", replaySeasonIds),
    fetchSeasonHistory(reads, "TeamWeekStatLine", replaySeasonIds, seasonId),
    fetchSeasonDraftPicks<DatabaseRecord>(seasonId),
    fetchSeasonHistory(reads, "TeamSeasonStatLine", priorSeasonIds.slice(-4)),
  ]);
  const effectiveTeamWeeks = mergeTeamWeekRows(
    teamWeeks,
    rebuild?.teamWeeks ?? inputOverrides.teamWeeks,
  );
  const modelCacheEntries: Array<[string, DatabaseRecord[]]> = [
    ["Season", seasons],
    ["Week", weeks],
    ["Team", teams],
    ["Franchise", franchises],
    ["TeamAward", teamAwards],
    ["TeamAwards", teamAwards],
    ["Matchup", matchups],
    ["PlayerNHLStatLine", playerNhlRows],
    ["PlayerNHL", playerNhlRows],
    ["TeamWeekStatLine", effectiveTeamWeeks],
    ["DraftPick", draftPicks],
    ["PreseasonOwnerTeamSeasons", teamSeasons],
  ];

  modelCacheEntries.push([
    "PlayerDayStatLine",
    inputOverrides.playerDays ??
      (await withArchivedTeamDays(
        seasonId,
        weeks.filter((w) => w.seasonId === seasonId).map((w) => String(w.id)),
        playerDays,
      )),
  ]);

  return new Map<string, DatabaseRecord[]>(modelCacheEntries);
}

function createPowerEngineContext(
  modelCache: ModelCache,
  seasonId: string,
  observationDate = leagueDay(),
): PowerRankingsContext {
  const seasons = modelCache.get("Season") ?? [];
  const season = seasons.find((row) => String(row.id) === seasonId) ?? {};
  const categories = seasonCategories(season);
  const openingWeek = (modelCache.get("Week") ?? [])
    .filter((row) => String(row.seasonId) === seasonId)
    .sort((a, b) =>
      formatDateOnly(a.startDate).localeCompare(formatDateOnly(b.startDate)),
    )[0];
  const teams = (modelCache.get("Team") ?? []).filter(
    (row) => String(row.seasonId) === seasonId,
  );
  const days = modelCache.get("PlayerDayStatLine") ?? [];
  const picks = modelCache.get("DraftPick") ?? [];
  const openingDate = formatDateOnly(openingWeek?.startDate);
  const rosters = teams.flatMap((team) => {
    const snapshot = days.filter(
      (row) =>
        String(row.seasonId) === seasonId &&
        row.gshlTeamId === team.id &&
        formatDateOnly(row.date) === openingDate,
    );
    if (snapshot.length) return snapshot;
    return picks.filter(
      (row) =>
        String(row.seasonId) === seasonId &&
        row.gshlTeamId === team.id &&
        row.playerId &&
        (!row.onClockEndedAt ||
          formatDateOnly(row.onClockEndedAt) <= openingDate),
    );
  });
  const playerNhlRows = modelCache.get("PlayerNHLStatLine") ?? [];
  const talentSnapshots = buildWeeklyTalentSnapshots({
    observationDate,
    season,
    seasons,
    teams,
    weeks: modelCache.get("Week") ?? [],
    playerDays: days,
    draftPicks: picks,
    playerNhlRows,
    teamWeeks: modelCache.get("TeamWeekStatLine") ?? [],
  });
  const preseason =
    rosters.length &&
    playerNhlRows.some(
      (row) => String(row.seasonId) !== seasonId && Number(row.GP) > 0,
    )
      ? buildPreseasonStandingsProjections({
          season,
          seasons,
          teams,
          rosters,
          playerNhlRows,
          historicalTeams: modelCache.get("Team") ?? [],
          franchises: modelCache.get("Franchise") ?? [],
          teamSeasons:
            modelCache.get("PreseasonOwnerTeamSeasons") ??
            modelCache.get("TeamSeasonStatLine") ??
            [],
        })
      : [];
  return vm.createContext({
    console,
    PowerRankingsAlgo: {},
    LeagueRuntime: {
      talentSnapshots,
      weeklyCategoryStrength,
      preseasonProjections: preseason,
      readModel(modelName: string): DatabaseRecord[] {
        return cloneRows(modelCache.get(modelName) ?? []);
      },
      core: {
        date: {
          formatDateOnly,
        },
        parse: {
          toNumber,
          parseScore(value: unknown): number | null {
            const numeric = toNumber(value);
            return Number.isFinite(numeric) ? numeric : null;
          },
          normalizeSeasonId,
        },
        constants: {
          MATCHUP_CATEGORY_RULES: categories.map((field) => ({
            field,
            higherBetter: field !== "GAA",
          })),
          SeasonType,
        },
      },
    },
  }) as PowerRankingsContext;
}

export async function openingProjections(seasonId: string) {
  const cache = await loadModelCache(seasonId);
  return createPowerEngineContext(cache, seasonId).LeagueRuntime
    .preseasonProjections;
}

async function loadPowerRankingsAlgo(
  seasonId: string,
  modelCache: ModelCache,
  todayDate: string,
  afterWeekId?: string,
): Promise<PowerRankingsAlgoApi> {
  const source = await readPowerEngineSource();
  const context = createPowerEngineContext(modelCache, seasonId, todayDate);
  vm.runInContext(source, context, { filename: POWER_ENGINE_FILE });

  const api = context.PowerRankingsAlgo;
  if (!api || typeof api.updatePowerRankingsForSeason !== "function") {
    throw new Error("[power-engine] Failed to load local power engine.");
  }
  const scoped = (name: string) =>
    (modelCache.get(name) ?? []).filter((t) => t.seasonId === seasonId);
  return {
    updatePowerRankingsForSeason(id, opts) {
      const publisher = createPowerPublisher({
        todayDate,
        afterWeekId,
        season: modelCache.get("Season")!.find((t) => t.id === id)!,
        weeks: scoped("Week"),
        teams: scoped("Team"),
        teamWeeks: scoped("TeamWeekStatLine"),
        matchups: scoped("Matchup"),
        projections: context.LeagueRuntime.preseasonProjections,
      });
      context.LeagueRuntime.publishWeek = publisher.publishWeek;
      const rated = publisher.finish(
        api.updatePowerRankingsForSeason(id, {
          ...opts,
          todayDate,
          returnRows: true,
        }),
      );
      const missing =
        rated.weekUpdates?.filter(
          (row) =>
            (row.powerTalentDetails as { rosterSize?: number } | undefined)
              ?.rosterSize === 0,
        ) ?? [];
      if (missing.length)
        console.warn(
          "[power] Missing roster and draft evidence for " +
            missing.length +
            " team-weeks; no category adjustment applied.",
          missing.slice(0, 5).map((row) => ({
            seasonId: id,
            weekId: row.weekId,
            teamId: row.gshlTeamId,
          })),
        );
      if (opts?.returnRows === false) {
        delete rated.weekUpdates;
        delete rated.seasonUpdates;
        delete rated.matchupUpdates;
      } else rated.source = { matchups: scoped("Matchup") };
      return rated;
    },
  };
}

function buildFixtureModelCache(
  _seasonId: string,
  data: PowerRankingFixtureData,
): ModelCache {
  return new Map<string, DatabaseRecord[]>([
    ["Season", cloneRows(data.seasons)],
    ["Week", cloneRows(data.weeks)],
    ["Team", cloneRows(data.teams)],
    ["Franchise", cloneRows(data.franchises)],
    ["TeamAward", cloneRows(data.teamAwards ?? [])],
    ["TeamAwards", cloneRows(data.teamAwards ?? [])],
    ["Player", cloneRows(data.players ?? [])],
    ["Matchup", cloneRows(data.matchups ?? [])],
    ["PlayerNHLStatLine", cloneRows(data.playerNhlRows ?? [])],
    ["PlayerNHL", cloneRows(data.playerNhlRows ?? [])],
    ["TeamWeekStatLine", cloneRows(data.teamWeeks ?? [])],
    ["TeamSeasonStatLine", cloneRows(data.teamSeasons ?? [])],
    ["PlayerDayStatLine", cloneRows(data.playerDays ?? [])],
    ["DraftPick", cloneRows(data.draftPicks ?? [])],
  ]);
}

export async function runPowerRankingsFixture(
  seasonId: string,
  data: PowerRankingFixtureData,
  options: PowerRankingRunOptions = {},
) {
  const api = await loadPowerRankingsAlgo(
    seasonId,
    buildFixtureModelCache(seasonId, data),
    options.todayDate ?? leagueDay(),
    options.afterWeekId,
  );
  return api.updatePowerRankingsForSeason(seasonId, {
    ...options,
    dryRun: true,
    returnRows: true,
  });
}

/** Isolated tests of legacy Elo, scheduling and preseason diagnostics. */
export async function runLegacyPowerDiagnosticsFixture(
  seasonId: string,
  data: PowerRankingFixtureData,
  options: Omit<PowerRankingRunOptions, "inputOverrides"> = {},
): Promise<PowerRankingEngineResult> {
  const normalizedSeasonId = normalizeSeasonId(
    seasonId,
    "runPowerRankingsFixture",
  );
  const source = await readPowerEngineSource();
  const context = createPowerEngineContext(
    buildFixtureModelCache(normalizedSeasonId, data),
    normalizedSeasonId,
    options.todayDate,
  );
  vm.runInContext(source, context, { filename: POWER_ENGINE_FILE });
  const api = context.PowerRankingsAlgo;
  if (!api) {
    throw new Error("[power-engine] Failed to load fixture power engine.");
  }
  return api.updatePowerRankingsForSeason(normalizedSeasonId, {
    weekTypes: options.weekTypes ?? null,
    seasonType: options.seasonType ?? null,
    dryRun: true,
    logToConsole: options.logToConsole ?? false,
    returnRows: true,
    todayDate: options.todayDate ?? null,
  });
}

export async function runLocalPowerRankingsSeason(
  seasonId: string,
  options: PowerRankingRunOptions = {},
): Promise<PowerRankingEngineResult> {
  const normalizedSeasonId = normalizeSeasonId(
    seasonId,
    "runLocalPowerRankingsSeason",
  );
  const api = await loadPowerRankingsAlgo(
    normalizedSeasonId,
    await loadModelCache(
      normalizedSeasonId,
      options.inputOverrides,
      options.reads,
    ),
    options.todayDate ?? leagueDay(),
    options.afterWeekId,
  );
  return api.updatePowerRankingsForSeason(normalizedSeasonId, {
    weekTypes: options.weekTypes ?? null,
    seasonType: options.seasonType ?? null,
    dryRun: options.dryRun ?? true,
    logToConsole: options.logToConsole ?? false,
    returnRows: options.returnRows ?? true,
    todayDate: options.todayDate ?? null,
  });
}
