import type {
  CategoryResult,
  MatchupDetailsPayload,
  PlayerStatRow,
} from "@gshl-types";
import type { PlayerInjury } from "@gshl-lib/types/injuries";
import type { NHLGame } from "@gshl-lib/types/nhl";
import {
  countScheduledStarters,
  formatMatchupPlayerName,
} from "./matchup-details";

export interface SwingCategoryPill {
  key: string;
  label: string;
  winner: "away" | "home" | "tie";
  awayValue: string;
  homeValue: string;
  marginLabel: string;
  tightness: number;
}

export interface MatchupTodaySideSummary {
  starters: number | null;
  skaters: number;
  goalies: number;
  goalieNames: string[];
  liveCount: number;
  upcomingCount: number;
}

export interface MatchupPulseSummary {
  statusLabel: string;
  headline: string;
  subline: string;
  tiedCount: number;
  swingCategories: SwingCategoryPill[];
  awayToday: MatchupTodaySideSummary;
  homeToday: MatchupTodaySideSummary;
  liveGamesCount: number;
  upcomingGamesCount: number;
}

const SWING_THRESHOLDS: Record<string, number> = {
  G: 1,
  A: 1,
  P: 2,
  PPP: 1,
  SOG: 8,
  HIT: 4,
  BLK: 4,
  W: 1,
  SO: 1,
  GA: 2,
  SV: 15,
  GAA: 0.35,
  SVP: 0.015,
  "SV%": 0.015,
};

function parseNumeric(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function formatDiff(key: string, diff: number): string {
  const upper = key.toUpperCase();
  if (upper === "GAA") return diff.toFixed(2);
  if (upper === "SVP" || upper === "SV%") return diff.toFixed(3).replace(/^0/, "");
  return Number.isInteger(diff) ? String(diff) : diff.toFixed(1);
}

/**
 * Identifies tied and razor-close categories that can swing on today's slate,
 * sorted with tied categories first and smallest relative margins next.
 */
export function selectSwingCategories(
  categories: readonly CategoryResult[],
  awayAbbr: string,
  homeAbbr: string,
  limit = 5,
): SwingCategoryPill[] {
  const pills: SwingCategoryPill[] = [];

  for (const cat of categories) {
    if (cat.winner === "tie") {
      pills.push({
        key: cat.key,
        label: cat.label,
        winner: "tie",
        awayValue: cat.awayValue,
        homeValue: cat.homeValue,
        marginLabel: `Tied ${cat.awayValue}`,
        tightness: 0,
      });
      continue;
    }

    const awayNum = parseNumeric(cat.awayValue);
    const homeNum = parseNumeric(cat.homeValue);
    if (awayNum === null || homeNum === null) continue;

    const diff = Math.abs(awayNum - homeNum);
    const threshold =
      SWING_THRESHOLDS[cat.key.toUpperCase()] ??
      SWING_THRESHOLDS[cat.label.toUpperCase()] ??
      2;

    if (diff <= threshold) {
      const leader = cat.winner === "away" ? awayAbbr : homeAbbr;
      const isLowerBetter =
        cat.key.toUpperCase() === "GAA" || cat.key.toUpperCase() === "GA";
      const prefix = isLowerBetter ? "-" : "+";
      pills.push({
        key: cat.key,
        label: cat.label,
        winner: cat.winner,
        awayValue: cat.awayValue,
        homeValue: cat.homeValue,
        marginLabel: `${leader} ${prefix}${formatDiff(cat.key, diff)}`,
        tightness: diff / Math.max(threshold, 0.001),
      });
    }
  }

  return pills
    .sort((a, b) => a.tightness - b.tightness)
    .slice(0, limit);
}

function summarizeTodaySide(
  rows: ReadonlyArray<{
    game: NHLGame;
    players: readonly PlayerStatRow[];
  }>,
  injuries: readonly PlayerInjury[],
  injuriesLoaded: boolean,
): MatchupTodaySideSummary {
  const allPlayers = rows.flatMap((r) => r.players);
  const starters =
    injuriesLoaded || allPlayers.length === 0
      ? countScheduledStarters(allPlayers, injuries)
      : null;

  let skaters = 0;
  let goalies = 0;
  const goalieNames: string[] = [];
  let liveCount = 0;
  let upcomingCount = 0;

  for (const row of rows) {
    const state = row.game.gameState;
    const isLive = state === "LIVE" || state === "CRIT";
    const isUpcoming = state === "FUT" || state === "PRE";

    for (const p of row.players) {
      const isGoalie =
        p.posGroup === "G" || (p.nhlPos ?? []).includes("G");
      if (isGoalie) {
        goalies++;
        goalieNames.push(formatMatchupPlayerName(p));
      } else {
        skaters++;
      }
      if (isLive) liveCount++;
      else if (isUpcoming) upcomingCount++;
    }
  }

  return {
    starters,
    skaters,
    goalies,
    goalieNames,
    liveCount,
    upcomingCount,
  };
}

export function buildMatchupPulse(input: {
  details: MatchupDetailsPayload;
  categories: readonly CategoryResult[];
  scores: { away: number; home: number };
  isComplete: boolean;
  isActive: boolean;
  isUpcoming: boolean;
  todayRows: ReadonlyArray<{
    game: NHLGame;
    awayPlayers: readonly PlayerStatRow[];
    homePlayers: readonly PlayerStatRow[];
  }>;
  injuries: readonly PlayerInjury[];
  injuriesLoaded: boolean;
}): MatchupPulseSummary {
  const {
    details,
    categories,
    scores,
    isComplete,
    isActive,
    isUpcoming,
    todayRows,
    injuries,
    injuriesLoaded,
  } = input;

  const awayName = details.teams.away?.name ?? "Away";
  const homeName = details.teams.home?.name ?? "Home";
  const awayAbbr = details.teams.away?.abbr ?? awayName;
  const homeAbbr = details.teams.home?.abbr ?? homeName;

  const tiedCount = categories.filter((c) => c.winner === "tie").length;
  const swingCategories = selectSwingCategories(
    categories,
    awayAbbr,
    homeAbbr,
  );

  const awayToday = summarizeTodaySide(
    todayRows.map((r) => ({ game: r.game, players: r.awayPlayers })),
    injuries,
    injuriesLoaded,
  );
  const homeToday = summarizeTodaySide(
    todayRows.map((r) => ({ game: r.game, players: r.homePlayers })),
    injuries,
    injuriesLoaded,
  );

  const liveGamesCount = todayRows.filter(
    (r) => r.game.gameState === "LIVE" || r.game.gameState === "CRIT",
  ).length;
  const upcomingGamesCount = todayRows.filter(
    (r) => r.game.gameState === "FUT" || r.game.gameState === "PRE",
  ).length;

  let statusLabel = "In Play";
  let headline = "";
  let subline = "";

  if (isUpcoming) {
    statusLabel = "Upcoming";
    headline = `${awayName} at ${homeName}`;
    subline = details.week?.weekNum
      ? `Week ${details.week.weekNum} matchup preview`
      : "Matchup preview";
  } else if (isComplete) {
    statusLabel = "Final";
    if (details.matchup.tie) {
      headline = `Final — Tied ${scores.away}–${scores.home}`;
    } else if (details.matchup.awayWin || scores.away > scores.home) {
      headline = `${awayName} wins ${scores.away}–${scores.home}`;
    } else if (details.matchup.homeWin || scores.home > scores.away) {
      headline = `${homeName} wins ${scores.home}–${scores.away}`;
    } else {
      headline = `Final ${scores.away}–${scores.home}`;
    }
    subline =
      tiedCount > 0
        ? `${tiedCount} tied ${tiedCount === 1 ? "category" : "categories"}`
        : "Week complete";
  } else {
    statusLabel = liveGamesCount > 0 ? "Live Now" : isActive ? "In Play" : "Matchup";
    if (scores.away > scores.home) {
      headline = `${awayName} leads ${scores.away}–${scores.home}`;
    } else if (scores.home > scores.away) {
      headline = `${homeName} leads ${scores.home}–${scores.away}`;
    } else {
      headline = `Tied ${scores.away}–${scores.home}`;
    }

    const parts: string[] = [];
    if (swingCategories.length > 0) {
      parts.push(
        `${swingCategories.length} tight ${swingCategories.length === 1 ? "category" : "categories"} in play`,
      );
    }
    if (awayToday.starters !== null && homeToday.starters !== null) {
      const totalToday = awayToday.starters + homeToday.starters;
      if (totalToday === 0) {
        parts.push("No starters scheduled today");
      } else if (awayToday.starters > homeToday.starters) {
        parts.push(
          `${awayAbbr} holds a ${awayToday.starters}–${homeToday.starters} starter edge today`,
        );
      } else if (homeToday.starters > awayToday.starters) {
        parts.push(
          `${homeAbbr} holds a ${homeToday.starters}–${awayToday.starters} starter edge today`,
        );
      } else {
        parts.push(`Even ${awayToday.starters}–${homeToday.starters} in starters today`);
      }
    }
    subline = parts.join(" · ") || "Tracking live matchup categories";
  }

  return {
    statusLabel,
    headline,
    subline,
    tiedCount,
    swingCategories,
    awayToday,
    homeToday,
    liveGamesCount,
    upcomingGamesCount,
  };
}
