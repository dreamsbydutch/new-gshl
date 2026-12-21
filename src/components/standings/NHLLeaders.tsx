"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useNHLLeadersData } from "@gshl-hooks/features/useNHLLeadersData";
import { StandingsSkeleton } from "@gshl-skeletons";
import type { NHLLeaderStat } from "@gshl-lib/types/nhl-leaders";
import { abbreviatePlayerName, cn } from "@gshl-utils";
import {
  formatNHLLeaderStat,
  getNHLLeaderStat,
} from "@gshl-utils/features/nhl-leaders";
import { groupStats, statGroup } from "@gshl-utils/features/stat-sections";

const MAX_LEADERS = 100;
const PAGE_SIZE = 50;

const NHL_SKATER_COLUMNS: readonly NHLLeaderStat[] = [
  "GP",
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "TOI",
];

const NHL_GOALIE_COLUMNS: readonly NHLLeaderStat[] = [
  "GP",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
];

function formatNhlStatLabel(stat: NHLLeaderStat): string {
  if (stat === "SVP") return "SV%";
  if (stat === "TOI") return "TOI/G";
  return stat;
}

export function NHLLeaders() {
  const { data, isLoading, error, retry, selectedSeason, maxTeamGamesPlayed } =
    useNHLLeadersData();

  const [group, setGroup] = useState<"skaters" | "goalies">("skaters");
  const [sortStat, setSortStat] = useState<NHLLeaderStat>("P");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [scrolledX, setScrolledX] = useState(false);

  const rawColumns =
    group === "goalies" ? NHL_GOALIE_COLUMNS : NHL_SKATER_COLUMNS;
  const columns = useMemo(
    () => groupStats([...rawColumns], (key) => key),
    [rawColumns],
  );
  const activeStat: NHLLeaderStat = rawColumns.includes(sortStat)
    ? sortStat
    : group === "goalies"
      ? "W"
      : "P";

  const top100 = useMemo(() => {
    const source =
      group === "goalies" ? (data?.goalies ?? []) : (data?.skaters ?? []);
    const minimumGoalieSeconds = maxTeamGamesPlayed * 60 * 60 * 0.15;
    const filtered =
      group === "goalies" && (activeStat === "GAA" || activeStat === "SVP")
        ? source.filter((player) => player.stats.TOI >= minimumGoalieSeconds)
        : source;

    const dirMultiplier = direction === "asc" ? 1 : -1;
    return [...filtered]
      .sort((a, b) => {
        const left = getNHLLeaderStat(a, activeStat);
        const right = getNHLLeaderStat(b, activeStat);
        if (left === null) return right === null ? a.id - b.id : 1;
        if (right === null) return -1;
        return (
          dirMultiplier * (left - right) ||
          b.stats.GP - a.stats.GP ||
          a.name.localeCompare(b.name)
        );
      })
      .slice(0, MAX_LEADERS);
  }, [activeStat, data?.goalies, data?.skaters, direction, group, maxTeamGamesPlayed]);

  const totalPages = Math.max(1, Math.ceil(top100.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages - 1);
  const startRank = currentPage * PAGE_SIZE + 1;
  const rows = top100.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  );

  if (isLoading) return <StandingsSkeleton />;

  const handleGroupChange = (nextGroup: "skaters" | "goalies") => {
    setGroup(nextGroup);
    setSortStat(nextGroup === "goalies" ? "W" : "P");
    setDirection("desc");
    setPage(0);
  };

  const handleSort = (stat: NHLLeaderStat) => {
    if (activeStat === stat) {
      setDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortStat(stat);
      setDirection(stat === "GAA" || stat === "GA" ? "asc" : "desc");
    }
    setPage(0);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            {selectedSeason?.name ?? "NHL"} Official Stats
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-slate-950">
            Top {MAX_LEADERS} NHL scoring leaders
          </h2>
        </div>
        <div
          role="group"
          aria-label="Filter NHL leaders"
          className="inline-flex rounded-xl bg-slate-100 p-1"
        >
          {(
            [
              { key: "skaters", label: "Skaters" },
              { key: "goalies", label: "Goalies" },
            ] as const
          ).map(({ key, label }) => {
            const active = group === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => handleGroupChange(key)}
                className={cn(
                  "min-h-8 rounded-lg px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                  active
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-950",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-center text-sm text-slate-600">
          {error}{" "}
          <button type="button" className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      ) : null}

      <div
        role="region"
        aria-label="NHL scoring leaders"
        tabIndex={0}
        onScroll={(event) => {
          const next = event.currentTarget.scrollLeft > 8;
          setScrolledX((prev) => (prev === next ? prev : next));
        }}
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
      >
        <table className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            {selectedSeason?.name ?? "NHL"} {group} leaders sorted by{" "}
            {formatNhlStatLabel(activeStat)}{" "}
            {direction === "desc" ? "descending" : "ascending"}
          </caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="w-8 px-2 py-2.5 text-center">
                #
              </th>
              <th
                scope="col"
                className={cn(
                  "sticky left-0 z-10 bg-slate-50 py-2.5 text-left transition-[max-width,padding] duration-150 motion-reduce:transition-none",
                  scrolledX
                    ? "max-w-28 px-2 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] sm:max-w-36"
                    : "max-w-36 px-3 sm:max-w-44",
                )}
              >
                Player
              </th>
              {columns.map((stat) => (
                <th
                  key={stat}
                  data-stat-group={statGroup(stat)}
                  scope="col"
                  aria-sort={
                    activeStat === stat
                      ? direction === "desc"
                        ? "descending"
                        : "ascending"
                      : "none"
                  }
                  className="px-2 py-1"
                >
                  <button
                    type="button"
                    onClick={() => handleSort(stat)}
                    aria-label={`Sort by ${formatNhlStatLabel(stat)}`}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1 rounded px-1.5 font-semibold transition-colors hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500",
                      activeStat === stat && "text-slate-950",
                    )}
                  >
                    {formatNhlStatLabel(stat)}
                    {activeStat === stat ? (
                      direction === "desc" ? (
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      )
                    ) : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((player, index) => {
              const rank = startRank + index;
              const teamAbbrev =
                player.team.split(",").pop()?.trim() ?? player.team;
              return (
                <tr
                  key={player.id}
                  className="group bg-white hover:bg-slate-50/90"
                >
                  <td className="px-2.5 py-2 text-center text-xs font-semibold text-slate-400">
                    {rank}
                  </td>
                  <th
                    scope="row"
                    title={player.name}
                    className={cn(
                      "sticky left-0 z-10 bg-white py-2 text-left font-normal transition-[max-width,padding] duration-150 group-hover:bg-slate-50/90 motion-reduce:transition-none",
                      scrolledX
                        ? "max-w-28 px-2 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] sm:max-w-36"
                        : "max-w-36 px-3 sm:max-w-44",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      {teamAbbrev ? (
                        <NHLLogo
                          team={{ name: teamAbbrev, logoUrl: "" }}
                          size={scrolledX ? 16 : 20}
                          className="!mx-0 shrink-0"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">
                          <PlayerProfileTrigger
                            nhlId={player.id}
                            name={player.name}
                          >
                            {abbreviatePlayerName(player.name)}
                          </PlayerProfileTrigger>
                        </div>
                        {!scrolledX ? (
                          <span className="block truncate text-[11px] text-slate-500">
                            {player.team}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </th>
                  {columns.map((stat) => (
                    <td
                      key={stat}
                      data-stat-group={statGroup(stat)}
                      className={cn(
                        "px-2.5 py-2 font-mono",
                        activeStat === stat
                          ? "bg-slate-50/90 font-bold text-slate-950"
                          : "text-slate-600",
                      )}
                    >
                      {formatNHLLeaderStat(stat, getNHLLeaderStat(player, stat))}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            NHL scoring leaders are not available yet for this season.
          </p>
        ) : null}
      </div>

      {top100.length > 0 ? (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <p role="status">
            Showing {startRank}–{startRank + rows.length - 1} of top{" "}
            {top100.length} · Page {currentPage + 1} of {totalPages}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous NHL leaders page"
              disabled={currentPage <= 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Prev
            </button>
            <button
              type="button"
              aria-label="Next NHL leaders page"
              disabled={currentPage + 1 >= totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages - 1, value + 1))
              }
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
