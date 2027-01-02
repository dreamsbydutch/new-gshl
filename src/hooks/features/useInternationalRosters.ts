"use client";
import { useMemo, useState } from "react";
import { useInternationalRosterPool } from "../main/useInternationalRosterPool";
import {
  internationalProjections,
  projectedCountry,
  rosterLevels,
  toggleRosterLevel,
  type Candidate,
} from "../../lib/utils/features/international-rosters";

const NUMERIC_PLAYER_SORTS = new Set<string>([
  "rating",
  "offense",
  "defense",
  "powerPlay",
  "penaltyKill",
]);

function parseMin(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function useInternationalRosters() {
  const { data, isLoading, error, retry } = useInternationalRosterPool();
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
  const [rosterFilter, setRosterFilter] = useState("");
  const [combinedFilter, setCombinedFilter] = useState("");
  const [minRating, setMinRating] = useState("");
  const [minOffense, setMinOffense] = useState("");
  const [minDefense, setMinDefense] = useState("");
  const [minPowerPlay, setMinPowerPlay] = useState("");
  const [minPenaltyKill, setMinPenaltyKill] = useState("");
  const [playerSort, setPlayerSort] = useState<
    | "player"
    | "pos"
    | "country"
    | "roster"
    | "combined"
    | "rating"
    | "offense"
    | "defense"
    | "powerPlay"
    | "penaltyKill"
  >("rating");
  const [playerAsc, setPlayerAsc] = useState(false);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(50);

  const { teams, overview, players } = useMemo(() => {
    const result = new Map<string, Candidate[]>();
    for (const player of data?.players ?? []) {
      const { country, estimatedCountry } = projectedCountry(
        player.nhlPlayerId,
        player.hockeyNationality,
        player.provisional,
      );
      if (!country || (!includeEstimates && estimatedCountry)) continue;
      const pool = result.get(country) ?? [];
      pool.push({
        ...player,
        country,
        estimatedCountry,
      });
      result.set(country, pool);
    }
    return internationalProjections(result);
  }, [data, includeEstimates]);
  const countries = [...teams.keys()].sort();
  const country = teams.has(selected) ? selected : countries[0];
  const rosters = teams.get(country ?? "") ?? [];
  const query = search.trim().toLowerCase();
  const minR = parseMin(minRating);
  const minO = parseMin(minOffense);
  const minD = parseMin(minDefense);
  const minPP = parseMin(minPowerPlay);
  const minPK = parseMin(minPenaltyKill);

  const filtered = players.filter((row) => {
    if (filter && row.country !== filter && row.combined?.team !== filter)
      return false;
    if (
      position &&
      row.player.position !== position &&
      !(
        row.player.position === "F" &&
        (row.player.positions.includes(position) ||
          ((position === "LW" || position === "RW") &&
            row.player.positions.includes(position[0]!)))
      )
    )
      return false;
    if (rosterFilter) {
      if (rosterFilter === "none" && row.national) return false;
      if (rosterFilter === "any" && !row.national) return false;
      if (
        rosterFilter !== "none" &&
        rosterFilter !== "any" &&
        row.national !== rosterFilter
      )
        return false;
    }
    if (combinedFilter) {
      const label = row.combined
        ? `${row.combined.team} ${row.combined.tier}`
        : "";
      if (combinedFilter === "none" && label) return false;
      if (combinedFilter === "any" && !label) return false;
      if (
        combinedFilter !== "none" &&
        combinedFilter !== "any" &&
        label !== combinedFilter
      )
        return false;
    }
    if (minR != null && row.player.rating < minR) return false;
    if (
      minO != null &&
      (row.player.sides?.offense == null || row.player.sides.offense < minO)
    )
      return false;
    if (
      minD != null &&
      (row.player.sides?.defense == null || row.player.sides.defense < minD)
    )
      return false;
    if (
      minPP != null &&
      (row.player.sides?.powerPlay == null ||
        row.player.sides.powerPlay < minPP)
    )
      return false;
    if (
      minPK != null &&
      (row.player.sides?.penaltyKill == null ||
        row.player.sides.penaltyKill < minPK)
    )
      return false;
    if (query && !row.player.playerName.toLowerCase().includes(query))
      return false;
    return true;
  });

  const sortedPlayers = [...filtered].sort((a, b) => {
    const dir = playerAsc ? 1 : -1;
    const compareNullableNum = (
      va: number | null | undefined,
      vb: number | null | undefined,
    ) => {
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return dir * (va - vb);
    };
    const compareNullableText = (va: string, vb: string) => {
      if (!va && !vb) return 0;
      if (!va) return 1;
      if (!vb) return -1;
      return dir * va.localeCompare(vb);
    };
    let primary = 0;
    switch (playerSort) {
      case "player":
        primary = dir * a.player.playerName.localeCompare(b.player.playerName);
        break;
      case "pos": {
        const posLabel = (p: Candidate) =>
          p.position === "F" && p.positions.length
            ? p.positions.join("/")
            : p.position;
        primary = dir * posLabel(a.player).localeCompare(posLabel(b.player));
        break;
      }
      case "country":
        primary = dir * a.country.localeCompare(b.country);
        break;
      case "roster":
        primary = compareNullableText(a.national ?? "", b.national ?? "");
        break;
      case "combined":
        primary = compareNullableText(
          a.combined ? `${a.combined.team} ${a.combined.tier}` : "",
          b.combined ? `${b.combined.team} ${b.combined.tier}` : "",
        );
        break;
      case "rating":
        primary = dir * (a.player.rating - b.player.rating);
        break;
      case "offense":
        primary = compareNullableNum(
          a.player.sides?.offense,
          b.player.sides?.offense,
        );
        break;
      case "defense":
        primary = compareNullableNum(
          a.player.sides?.defense,
          b.player.sides?.defense,
        );
        break;
      case "powerPlay":
        primary = compareNullableNum(
          a.player.sides?.powerPlay,
          b.player.sides?.powerPlay,
        );
        break;
      case "penaltyKill":
        primary = compareNullableNum(
          a.player.sides?.penaltyKill,
          b.player.sides?.penaltyKill,
        );
        break;
    }
    return (
      primary ||
      b.player.rating - a.player.rating ||
      a.player.playerName.localeCompare(b.player.playerName)
    );
  });

  const hasPlayerFilters = Boolean(
    search ||
      filter ||
      position ||
      rosterFilter ||
      combinedFilter ||
      minRating ||
      minOffense ||
      minDefense ||
      minPowerPlay ||
      minPenaltyKill,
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
    rosterFilter,
    setRosterFilter: (value: string) => {
      setRosterFilter(value);
      setLimit(50);
    },
    combinedFilter,
    setCombinedFilter: (value: string) => {
      setCombinedFilter(value);
      setLimit(50);
    },
    minRating,
    setMinRating: (value: string) => {
      setMinRating(value);
      setLimit(50);
    },
    minOffense,
    setMinOffense: (value: string) => {
      setMinOffense(value);
      setLimit(50);
    },
    minDefense,
    setMinDefense: (value: string) => {
      setMinDefense(value);
      setLimit(50);
    },
    minPowerPlay,
    setMinPowerPlay: (value: string) => {
      setMinPowerPlay(value);
      setLimit(50);
    },
    minPenaltyKill,
    setMinPenaltyKill: (value: string) => {
      setMinPenaltyKill(value);
      setLimit(50);
    },
    playerSort,
    playerAsc,
    sortPlayersBy: (key: typeof playerSort) => {
      if (key === playerSort) {
        setPlayerAsc(!playerAsc);
      } else {
        setPlayerSort(key);
        setPlayerAsc(!NUMERIC_PLAYER_SORTS.has(key));
      }
      setLimit(50);
    },
    hasPlayerFilters,
    resetPlayerFilters: () => {
      setSearch("");
      setFilter("");
      setPosition("");
      setRosterFilter("");
      setCombinedFilter("");
      setMinRating("");
      setMinOffense("");
      setMinDefense("");
      setMinPowerPlay("");
      setMinPenaltyKill("");
      setLimit(50);
    },
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setLimit(50);
    },
    players: sortedPlayers.slice(0, limit),
    playerCount: sortedPlayers.length,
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
