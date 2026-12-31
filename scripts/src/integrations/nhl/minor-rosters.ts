import { load } from "cheerio";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { canonicalName } from "../../domains/maintenance/player-directory";
import { singleRole } from "../../domains/maintenance/forward-fallbacks";

const leagues = {
  AHL: "ahl1941",
  OHL: "ohl1989",
  WHL: "whl1979",
  QMJHL: "qmjhl2025",
};
type League = keyof typeof leagues;
type TeamSeason = {
  season: number;
  gameTypeId: number;
  leagueAbbrev: string;
  gamesPlayed: number;
  teamName?: { default?: string };
};
export type Landing = {
  playerId: number;
  position: string;
  birthDate: string;
  shootsCatches?: string;
  firstName: { default: string };
  lastName: { default: string };
  seasonTotals?: TeamSeason[];
};

export function teamLinks(html: string, year: number) {
  const doc = load(html);
  const links = new Map<string, string>();
  for (const a of doc("a[href]").toArray()) {
    const url = doc(a).attr("href") ?? "";
    if (
      !/^\/ihdb\/stats\/leagues\/seasons\/teams\/\d+\.html$/.test(url) ||
      !url.endsWith(year + ".html")
    )
      continue;
    const name = canonicalName(doc(a).text());
    if (name) links.set(name, url);
  }
  return Object.fromEntries(links);
}

export function rosterPositions(html: string) {
  const doc = load(html);
  const rows: { name: string; birthDate: string; position: string }[] = [];
  for (const tr of doc("tr").toArray()) {
    const values = doc(tr)
      .children("td")
      .toArray()
      .map((cell) => doc(cell).text().trim());
    const birthDate = values.find((v) => /^\d{4}-\d\d-\d\d$/.test(v));
    const position = singleRole(values[2]);
    if (values[1] && position && birthDate)
      rows.push({ name: canonicalName(values[1]), birthDate, position });
  }
  return rows;
}

// Store only the team links and the minimum fields needed for exact identity matching.
export function minorRosterLookup(directory: string, offline: boolean) {
  const memo = new Map<string, Promise<unknown>>();
  async function cached<T>(url: string, parse: (html: string) => T) {
    const file = join(directory, url.split("/").at(-1)! + ".json");
    async function get() {
      try {
        return JSON.parse(await readFile(file, "utf8")) as T;
      } catch (error) {
        if (offline || (error as NodeJS.ErrnoException).code !== "ENOENT")
          throw error;
      }
      await delay(1200);
      const response = await fetch("https://www.hockeydb.com" + url, {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error("Unavailable minor roster");
      const data = parse(await response.text());
      await mkdir(directory, { recursive: true });
      await writeFile(file, JSON.stringify(data));
      return data;
    }
    if (!memo.has(file)) memo.set(file, get());
    return memo.get(file) as Promise<T>;
  }
  return async (profile: Landing, season: number) => {
    const year = season % 10000;
    const teams = (profile.seasonTotals ?? [])
      .filter(
        (s) =>
          s.season === season &&
          s.gameTypeId === 2 &&
          s.gamesPlayed > 0 &&
          Object.hasOwn(leagues, s.leagueAbbrev),
      )
      .sort((a, b) => b.gamesPlayed - a.gamesPlayed);
    for (const team of teams) {
      const league = team.leagueAbbrev as League;
      const links = await cached(
        "/ihdb/stats/leagues/seasons/" + leagues[league] + year + ".html",
        (html) => teamLinks(html, year),
      );
      const url = links[canonicalName(team.teamName?.default)];
      if (
        !url ||
        !/^\/ihdb\/stats\/leagues\/seasons\/teams\/\d+\.html$/.test(url)
      )
        continue;
      const roster = await cached(url, rosterPositions);
      const name = canonicalName(
        profile.firstName.default + " " + profile.lastName.default,
      );
      const matches = roster.filter(
        (p) => p.name === name && p.birthDate === profile.birthDate,
      );
      if (matches.length === 1)
        return { source: league, position: matches[0].position };
    }
  };
}
