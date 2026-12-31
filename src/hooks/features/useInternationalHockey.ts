"use client";
import { useAppSearchParams, useAppRouter } from "../main/useNextNavigation";
import { useInternationalGames } from "../main/useInternationalGames";
import {
  editionView,
  parseCompetition,
  filterGames,
  medalTable,
  recordGrid,
  tournamentHistory,
  teamRecords,
} from "@gshl-utils/features/international";

const sorts = ["points", "wins", "winPct", "diff", "gf", "gp"] as const;
const archiveViews = [
  ["games", "Games"],
  ["rounds", "By round"],
  ["groups", "Opponent groups"],
  ["history", "History"],
  ["medals", "All-time medals"],
] as const;
export function useInternationalHockey() {
  const { searchParams } = useAppSearchParams();
  const { replaceInPlace } = useAppRouter();
  const competition =
    parseCompetition(searchParams.get("competition")) ?? "best-on-best";
  const views =
    competition === "best-on-best"
      ? [...archiveViews, ["rosters", "Projected rosters"] as const]
      : competition === "world-juniors"
        ? [["tournament", "2027 tournament"] as const, ...archiveViews]
        : archiveViews;
  const view =
    views.find(([key]) => key === searchParams.get("view"))?.[0] ??
    (competition === "world-juniors" && !searchParams.has("year")
      ? "tournament"
      : "games");
  const { games, signedOut } = useInternationalGames(
    competition,
    view !== "rosters" && view !== "tournament",
  );
  const archive = games ?? [];
  const years = [...new Set(archive.map((g) => String(g.year)))];
  const teams = [
    ...new Set(archive.flatMap((g) => [g.teamA.team, g.teamB.team])),
  ].sort();
  const phases = [...new Set(archive.map((g) => g.phase))].sort();
  function chosen(key: string, options: string[]) {
    const value = searchParams.get(key);
    return value && options.includes(value) ? value : "";
  }
  const focus = chosen("focus", teams) || "Canada";
  const year = searchParams.has("year")
    ? chosen("year", years)
    : (years[0] ?? "");
  const phase = chosen("phase", phases),
    team = chosen("team", teams);
  const opponent = team
    ? chosen(
        "opponent",
        teams.filter((t) => t !== team),
      )
    : "";
  const sort = sorts.find((s) => s === searchParams.get("sort")) ?? "points";
  const matches = filterGames(archive, year, phase, team, opponent);
  const records = teamRecords(matches, sort);
  const limit = Math.min(
    matches.length,
    Math.max(30, Number.parseInt(searchParams.get("limit") ?? "", 10) || 30),
  );
  function change(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (key === "edition") {
      params.set("view", "games");
      key = "year";
      for (const k of ["team", "opponent", "phase"]) params.delete(k);
    }
    if (key === "competition" || key === "reset") {
      if (key === "competition" && (view === "rosters" || view === "tournament"))
        params.delete("view");
      for (const k of ["year", "team", "opponent", "phase", "sort"])
        params.delete(k);
    }
    if (key === "team" && (!value || value === opponent))
      params.delete("opponent");
    if (key !== "limit" && key !== "sort") params.delete("limit");
    if (key !== "reset") {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    replaceInPlace("/international?" + params.toString());
  }
  return {
    competition,
    view,
    views,
    focus,
    grid:
      view === "rounds" || view === "groups"
        ? recordGrid(archive, focus, view === "groups")
        : null,
    history: view === "history" ? tournamentHistory(competition, archive) : [],
    medals: view === "medals" ? medalTable(competition, archive) : [],
    years,
    teams,
    phases,
    year,
    phase,
    team,
    opponent,
    sort,
    sorts,
    records,
    change,
    loading: view !== "rosters" && view !== "tournament" && games === undefined,
    signedOut,
    total: matches.length,
    results: matches.slice(0, limit),
    editionLayout:
      view === "games" && year && !team && !opponent && !phase && matches.length
        ? editionView(matches)
        : null,
  } as const;
}
