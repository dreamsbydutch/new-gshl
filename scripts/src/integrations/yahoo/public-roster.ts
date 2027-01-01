import { setTimeout as delay } from "node:timers/promises";
import {
  parseDailyYahooRoster,
  type YahooRosterPlayer,
} from "../../domains/yahoo/daily-roster";

const ATTEMPTS = 3;
const GAP_MS = 1_000;

/** Reads a public Yahoo roster page. No login or browser is needed. */
export async function fetchPublicYahooRoster(
  leagueId: string,
  teamId: string,
  date: string,
): Promise<YahooRosterPlayer[]> {
  const url = `https://hockey.fantasysports.yahoo.com/hockey/${leagueId}/${teamId}?date=${date}`;
  let problem = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await delay(GAP_MS * attempt ** 2);
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control": "no-cache",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(30_000),
      });
      const html = await response.text();
      if (response.ok)
        return parseDailyYahooRoster(html, { leagueId, teamId, date });
      problem = `HTTP ${response.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : "no response";
    }
  }
  throw new Error(`Yahoo roster for team ${teamId} is unavailable: ${problem}`);
}
