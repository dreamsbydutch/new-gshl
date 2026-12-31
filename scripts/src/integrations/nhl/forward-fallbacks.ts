import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { ForwardProfile } from "../../domains/maintenance/forward-updates";
import {
  fallbackRole,
  selectNhlRole,
  type ForwardRow,
  type RoleReport,
  type RoleSelection,
} from "../../domains/maintenance/forward-fallbacks";
import { normalizeEligiblePositions } from "../../domains/maintenance/player-position";
import { HockeyDataCache } from "./game-value-source";
import { minorRosterLookup, type Landing } from "./minor-rosters";

const historyFile = (root: string, season: number) =>
  join(root, "history", season + ".json");

// Only raw NHL evidence belongs in history. Never promote provisional roles.
export async function storeRoleHistory(root: string, report: RoleReport) {
  if (
    !report.games ||
    !report.previews ||
    !report.players.length ||
    report.players.some((p) => "source" in p)
  )
    throw Error("Expected NHL-only role history");
  await mkdir(join(root, "history"), { recursive: true });
  const file = historyFile(root, report.season);
  const temp = file + "." + randomUUID() + ".tmp";
  await writeFile(temp, JSON.stringify(report));
  await rename(temp, file);
}

// Without both prior seasons, weaker sources would silently replace NHL roles.
export function requireRoleHistory(review: { historySeasons: number[] }) {
  if (review.historySeasons.length !== 2)
    throw Error("Missing prior NHL role history");
}

async function loadHistory(root: string, season: number) {
  const history = new Map<number, Map<string, ForwardRow>>();
  for (const year of [season - 10001, season - 20002]) {
    try {
      const report: RoleReport = JSON.parse(
        await readFile(historyFile(root, year), "utf8"),
      );
      if (report.season !== year || report.players.some((p) => "source" in p))
        throw Error("Mixed role history");
      const rows = new Map(report.players.map((p) => [p.nhlApiId, p]));
      if (rows.size !== report.players.length)
        throw Error("Ambiguous historical NHL IDs");
      history.set(year, rows);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  return history;
}

export async function resolveForwardFallbacks(
  report: RoleReport,
  players: readonly ForwardProfile[],
  root: string,
  options: {
    offline?: boolean;
    asOf?: Date;
    puckPedia?: ReadonlyMap<string, string>;
  } = {},
) {
  const history = await loadHistory(root, report.season);
  const current = new Map(report.players.map((p) => [p.nhlApiId, p]));
  const ids = new Map<string, number>();
  for (const p of players) {
    const id = p.nhlApiId?.trim();
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  const day = options.asOf ?? new Date();
  const directory = join(
    root,
    "fallback",
    String(Math.floor(day.getTime() / 604800000)),
  );
  const cache = new HockeyDataCache(directory, options.offline);
  const roster = minorRosterLookup(directory, !!options.offline);
  const resolved = new Map<string, RoleSelection>();
  let missingProfiles = 0,
    missingRosters = 0;
  // Include absent active forwards, but never pull a profile for an ambiguous ID.
  const candidates = new Set(current.keys());
  const known = new Set<string>();
  for (const p of players) {
    const id = p.nhlApiId?.trim();
    if (id && normalizeEligiblePositions(p.nhlPos).length) known.add(id);
    if (id && p.isActive && p.posGroup === "F" && ids.get(id) === 1)
      candidates.add(id);
  }
  for (const id of candidates) {
    let row = selectNhlRole(report.season, id, current.get(id), history);
    // Generic listings only fill a blank. Minor rosters need no NHL evidence.
    const blank = !known.has(id);
    if (
      row.source === "held" &&
      (blank || row.observed < 5) &&
      ids.get(id) === 1 &&
      /^\d{7}$/.test(id)
    ) {
      let profile: Landing | undefined;
      try {
        const value = await cache.json<Landing>(
          "https://api-web.nhle.com/v1/player/" + id + "/landing",
        );
        if (String(value.playerId) !== id) throw Error("Unmatched profile");
        profile = value;
      } catch {
        missingProfiles++;
      }
      if (profile) {
        if (!row.name)
          row.name = profile.firstName.default + " " + profile.lastName.default;
        if (row.observed < 5) {
          try {
            const match = await roster(profile, report.season);
            if (match) row = fallbackRole(row, match.source, match.position);
          } catch {
            missingRosters++;
          }
        }
        if (blank) row = fallbackRole(row, "profile", profile.position);
      }
      if (blank)
        row = fallbackRole(row, "puckpedia", options.puckPedia?.get(id));
    }
    resolved.set(id, row);
  }
  return {
    players: [...resolved.values()],
    historySeasons: [...history.keys()],
    missingProfiles,
    missingRosters,
  };
}
