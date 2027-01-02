"use client";
import { useMemo, useState } from "react";
import { useHockeyRatings } from "../main/useHockeyRatings";
import { useInternationalRosterPool } from "../main/useInternationalRosterPool";
import {
  internationalProjections,
  projectedCountry,
  rosterLevels,
  toggleRosterLevel,
  type Candidate,
} from "../../lib/utils/features/international-rosters";

export function useInternationalRosters() {
  const { data, isLoading, error, retry } = useInternationalRosterPool();
  const { data: liveRatings } = useHockeyRatings();
  const [selected, select] = useState("Canada");
  const [includeEstimates, setIncludeEstimates] = useState(true);
  const [view, setView] = useState("Overview");
  const [sort, setSort] = useState<
    "total" | "forward" | "defence" | "goalie" | "veterans" | "count"
  >("total");
  const [ascending, setAscending] = useState(false);
  const [levels, setLevels] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [position, setPosition] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(50);

  const { teams, overview, players } = useMemo(() => {
    const liveByPlayer = new Map(
      (liveRatings?.rows ?? []).map((row) => [row.nhlPlayerId, row]),
    );
    const result = new Map<string, Candidate[]>();
    for (const player of data?.players ?? []) {
      const { country, estimatedCountry } = projectedCountry(
        player.nhlPlayerId,
        player.hockeyNationality,
        player.provisional,
      );
      if (!country || (!includeEstimates && estimatedCountry)) continue;
      const live = liveByPlayer.get(player.nhlPlayerId);
      const liveMatch = live?.position === player.position ? live : undefined;
      const pool = result.get(country) ?? [];
      pool.push({
        ...player,
        rating: liveMatch ? liveMatch.talent.rating : player.rating,
        sides: liveMatch ? liveMatch.sides : player.sides,
        country,
        estimatedCountry,
      });
      result.set(country, pool);
    }
    return internationalProjections(result);
  }, [data, liveRatings, includeEstimates]);
  const countries = [...teams.keys()].sort();
  const country = teams.has(selected) ? selected : countries[0];
  const rosters = teams.get(country ?? "") ?? [];
  const query = search.trim().toLowerCase();
  const filtered = players.filter(
    (row) =>
      (!filter || row.country === filter || row.combined?.team === filter) &&
      (!position ||
        row.player.position === position ||
        (row.player.position === "F" &&
          (row.player.positions.includes(position) ||
            ((position === "LW" || position === "RW") &&
              row.player.positions.includes(position[0]!))))) &&
      (!query || row.player.playerName.toLowerCase().includes(query)),
  );
  return {
    view,
    setView,
    sort,
    ascending,
    sortBy: (key: typeof sort) => {
      setAscending(key === sort && !ascending);
      setSort(key);
    },
    rosterLevels,
    levels,
    toggleLevel: (level?: string) =>
      setLevels((previous) =>
        level ? toggleRosterLevel(previous, level) : [],
      ),
    overview: overview
      .filter((row) => !levels.length || levels.includes(row.name))
      .sort(
        (a, b) =>
          (ascending ? 1 : -1) * (a[sort] - b[sort]) ||
          b.total - a.total ||
          a.country.localeCompare(b.country),
      ),
    openTeam: (name: string) => {
      select(name);
      setView("Lineups");
    },
    filter,
    setFilter: (value: string) => {
      setFilter(value);
      setLimit(50);
    },
    position,
    setPosition: (value: string) => {
      setPosition(value);
      setLimit(50);
    },
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setLimit(50);
    },
    players: filtered.slice(0, limit),
    playerCount: filtered.length,
    showMore: () => setLimit(limit + 50),
    isLoading,
    stale: data?.stale,
    error,
    retry,
    rosters,
    country,
    countries,
    select,
    includeEstimates,
    setIncludeEstimates,
  };
}
