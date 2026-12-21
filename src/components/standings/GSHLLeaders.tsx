"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useStandingsData } from "@gshl-hooks";
import { useStats } from "@gshl-hooks/main/useStats";
import { StandingsSkeleton } from "@gshl-skeletons";
import { Skeleton } from "@gshl-ui";
import type {
  GSHLLeadersProps,
  GSHLLeaderStatKey,
} from "@gshl-types";
import type { StatsFilters } from "@gshl-lib/types/stats-browser";
import { abbreviatePlayerName, cn, formatGSHLLeaderValue } from "@gshl-utils";
import { groupStats, statGroup } from "@gshl-utils/features/stat-sections";
import {
  STATS_PAGE_SIZE,
  statsColumns,
} from "@gshl-utils/features/stats-browser";

const MAX_LEADERS = 100;
const MAX_LEADER_PAGES = Math.ceil(MAX_LEADERS / STATS_PAGE_SIZE);

const POSITION_OPTIONS: readonly {
  key: StatsFilters["position"];
  label: string;
}[] = [
  { key: "skater", label: "Skaters" },
  { key: "goalie", label: "Goalies" },
  { key: "C", label: "C" },
  { key: "LW", label: "LW" },
  { key: "RW", label: "RW" },
  { key: "D", label: "D" },
];

const TEAM_LEADER_COLUMNS: readonly GSHLLeaderStatKey[] = [
  "G",
  "A",
  "P",
  "PPP",
  "SOG",
  "HIT",
  "BLK",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "Rating",
];

const GSHL_GOALIE_DISPLAY_COLUMNS = [
  "GP",
  "W",
  "GA",
  "GAA",
  "SV",
  "SA",
  "SVP",
  "SO",
  "Rating",
] as const;

function formatStatLabel(stat: string): string {
  if (stat === "PM") return "+/−";
  if (stat === "SVP") return "SV%";
  if (stat === "Rating") return "Rtg";
  return stat;
}

function formatPlayerStatValue(
  value: number | null | undefined,
  stat: string,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (stat === "SVP") return value.toFixed(3).replace(/^0/, "");
  if (stat === "GAA") return value.toFixed(2);
  if (stat === "Rating") return value.toFixed(1);
  return Math.round(value).toLocaleString("en-US");
}

function GSHLPlayerLeadersTable() {
  const {
    selectedSeason,
    selectedSeasonId,
    teams,
    isLoading: seasonLoading,
  } = useStandingsData({
    standingsType: "overall",
    includeMatchups: false,
  });

  const teamById = useMemo(
    () => new Map(teams.map((team) => [String(team.id), team])),
    [teams],
  );

  const [position, setPosition] = useState<StatsFilters["position"]>("skater");
  const [sortStat, setSortStat] = useState<string>("P");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [scrolledX, setScrolledX] = useState(false);

  const rawColumns = statsColumns(position);
  const sortableColumns = useMemo(
    () => new Set<string>(rawColumns),
    [rawColumns],
  );
  const columns = useMemo(
    () =>
      groupStats(
        position === "goalie"
          ? [...GSHL_GOALIE_DISPLAY_COLUMNS]
          : [...rawColumns],
        (key) => key,
      ),
    [position, rawColumns],
  );
  const activeStat = rawColumns.some((col) => col === sortStat)
    ? sortStat
    : position === "goalie"
      ? "W"
      : "P";

  const filters = useMemo<StatsFilters>(
    () => ({
      seasonId: selectedSeasonId ?? "",
      seasonType: "RS",
      position,
      stat: activeStat,
      direction,
      page: Math.min(page, MAX_LEADER_PAGES - 1),
    }),
    [activeStat, direction, page, position, selectedSeasonId],
  );

  const result = useStats(filters, Boolean(selectedSeasonId));
  const isLoading =
    seasonLoading || Boolean(selectedSeasonId && !result.data && !result.error);

  const cappedTotal = Math.min(result.data?.total ?? 0, MAX_LEADERS);
  const totalPages = Math.max(
    1,
    Math.min(result.data?.pages ?? 1, MAX_LEADER_PAGES),
  );
  const currentPage = Math.min(result.data?.page ?? page, totalPages - 1);
  const startRank = currentPage * STATS_PAGE_SIZE + 1;
  const rows = result.data?.rows ?? [];

  const handlePositionChange = (nextPosition: StatsFilters["position"]) => {
    setPosition(nextPosition);
    const nextCols = statsColumns(nextPosition);
    if (!nextCols.some((col) => col === sortStat)) {
      setSortStat(nextPosition === "goalie" ? "W" : "P");
      setDirection("desc");
    }
    setPage(0);
  };

  const handleSort = (stat: string) => {
    if (activeStat === stat) {
      setDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortStat(stat);
      setDirection(stat === "GAA" ? "asc" : "desc");
    }
    setPage(0);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h2 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
          {selectedSeason?.name ?? "Season"} GSHL Top {MAX_LEADERS}
        </h2>
        <div
          role="group"
          aria-label="Filter by position"
          className="inline-flex rounded-lg bg-slate-100 p-0.5"
        >
          {POSITION_OPTIONS.map(({ key, label }) => {
            const active = position === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => handlePositionChange(key)}
                className={cn(
                  "min-h-7 rounded-md px-2.5 py-0.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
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

      {result.error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          {result.error}{" "}
          <button
            type="button"
            className="ml-2 underline"
            onClick={result.refresh}
          >
            Try again
          </button>
        </div>
      ) : isLoading ? (
        <div
          role="status"
          aria-label="Loading GSHL player leaders"
          className="space-y-2"
        >
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <Skeleton key={index} className="h-11 w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          <div
            role="region"
            aria-label="GSHL player leaders"
            tabIndex={0}
            onScroll={(event) => {
              const next = event.currentTarget.scrollLeft > 8;
              setScrolledX((prev) => (prev === next ? prev : next));
            }}
            className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            <table className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
              <caption className="sr-only">
                {selectedSeason?.name ?? "Season"} GSHL player leaders sorted by{" "}
                {formatStatLabel(activeStat)}{" "}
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
                  <th scope="col" className="px-2 py-2.5 text-center">
                    Team
                  </th>
                  {columns.map((stat) => {
                    const isSortable = sortableColumns.has(stat);
                    return (
                      <th
                        key={stat}
                        data-stat-group={statGroup(stat)}
                        scope="col"
                        aria-sort={
                          !isSortable
                            ? undefined
                            : activeStat === stat
                              ? direction === "desc"
                                ? "descending"
                                : "ascending"
                              : "none"
                        }
                        className="px-2 py-1"
                      >
                        {isSortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(stat)}
                            aria-label={`Sort by ${formatStatLabel(stat)}`}
                            className={cn(
                              "inline-flex min-h-9 items-center gap-1 rounded px-1.5 font-semibold transition-colors hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500",
                              activeStat === stat && "text-slate-950",
                            )}
                          >
                            {formatStatLabel(stat)}
                            {activeStat === stat ? (
                              direction === "desc" ? (
                                <ArrowDown
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ArrowUp
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )
                            ) : null}
                          </button>
                        ) : (
                          <span className="inline-flex min-h-9 items-center px-1.5 font-semibold">
                            {formatStatLabel(stat)}
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, index) => {
                  const rank = startRank + index;
                  const nhlTeam = row.nhlTeams[row.nhlTeams.length - 1] ?? "";
                  return (
                    <tr
                      key={row.id}
                      className="group bg-white hover:bg-slate-50/90"
                    >
                      <td className="px-2.5 py-2 text-center text-xs font-semibold text-slate-400">
                        {rank}
                      </td>
                      <th
                        scope="row"
                        title={row.name}
                        className={cn(
                          "sticky left-0 z-10 bg-white py-2 text-left font-normal transition-[max-width,padding] duration-150 group-hover:bg-slate-50/90 motion-reduce:transition-none",
                          scrolledX
                            ? "max-w-28 px-2 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)] sm:max-w-36"
                            : "max-w-36 px-3 sm:max-w-44",
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          {nhlTeam ? (
                            <NHLLogo
                              team={{ name: nhlTeam, logoUrl: "" }}
                              size={scrolledX ? 16 : 20}
                              className="!mx-0 shrink-0"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900">
                              <PlayerProfileTrigger
                                playerId={row.playerId}
                                name={row.name}
                              >
                                {abbreviatePlayerName(row.name)}
                              </PlayerProfileTrigger>
                            </div>
                            {!scrolledX ? (
                              <span className="block truncate text-[11px] text-slate-500">
                                {row.positions.join("/")}
                                {nhlTeam ? ` · ${nhlTeam}` : ""}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </th>
                      <td className="px-2 py-2 text-center">
                        {row.teams.length > 0 ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            {row.teams.map((rowTeam) => {
                              const fullTeam = teamById.get(String(rowTeam.id));
                              const logoUrl = fullTeam?.logoUrl;
                              const label =
                                fullTeam?.name ?? rowTeam.name ?? "Team";
                              return logoUrl ? (
                                <Image
                                  key={rowTeam.id}
                                  src={logoUrl}
                                  alt={label}
                                  title={label}
                                  width={22}
                                  height={22}
                                  className="h-5.5 w-5.5 shrink-0 object-contain"
                                />
                              ) : (
                                <span
                                  key={rowTeam.id}
                                  title={label}
                                  className="text-xs font-medium text-slate-500"
                                >
                                  {rowTeam.name}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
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
                          {formatPlayerStatValue(row.stats[stat], stat)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No recorded GSHL player stats yet for this season.
              </p>
            ) : null}
          </div>

          {cappedTotal > 0 ? (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <p role="status">
                Showing {startRank}–{startRank + rows.length - 1} of top{" "}
                {cappedTotal} · Page {currentPage + 1} of {totalPages}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous leaders page"
                  disabled={currentPage <= 0}
                  onClick={() => setPage((value) => Math.max(0, value - 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Prev
                </button>
                <button
                  type="button"
                  aria-label="Next leaders page"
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
        </>
      )}
    </div>
  );
}

function GSHLTeamLeadersTable() {
  const { selectedSeason, selectedSeasonId, teams, stats, isLoading } =
    useStandingsData({
      standingsType: "overall",
      includeMatchups: false,
    });

  const [sortStat, setSortStat] = useState<GSHLLeaderStatKey>("P");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [scrolledX, setScrolledX] = useState(false);

  const columns = useMemo(
    () => groupStats([...TEAM_LEADER_COLUMNS], (key) => key),
    [],
  );

  const sortedRows = useMemo(() => {
    const teamById = new Map(teams.map((team) => [String(team.id), team]));
    return stats
      .filter((row) => (row.GP ?? 0) > 0 && teamById.has(String(row.gshlTeamId)))
      .map((row) => ({
        row,
        team: teamById.get(String(row.gshlTeamId))!,
      }))
      .sort((a, b) => {
        const left = Number(a.row[sortStat]);
        const right = Number(b.row[sortStat]);
        const leftValid = Number.isFinite(left);
        const rightValid = Number.isFinite(right);
        if (!leftValid && rightValid) return 1;
        if (!rightValid && leftValid) return -1;
        const diff = (left || 0) - (right || 0);
        return (
          (direction === "asc" ? diff : -diff) ||
          (a.team.name ?? "").localeCompare(b.team.name ?? "")
        );
      });
  }, [direction, sortStat, stats, teams]);

  if (isLoading) return <StandingsSkeleton />;

  const handleSort = (stat: GSHLLeaderStatKey) => {
    if (sortStat === stat) {
      setDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortStat(stat);
      setDirection(stat === "GAA" || stat === "GA" ? "asc" : "desc");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 py-3">
      <div className="border-b border-slate-200 pb-2">
        <h2 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
          {selectedSeason?.name ?? "Season"} GSHL Team Leaders
        </h2>
      </div>

      <div
        role="region"
        aria-label="GSHL team leaders"
        tabIndex={0}
        onScroll={(event) => {
          const next = event.currentTarget.scrollLeft > 8;
          setScrolledX((prev) => (prev === next ? prev : next));
        }}
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
      >
        <table className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            {selectedSeason?.name ?? "Season"} GSHL team leaders sorted by{" "}
            {formatStatLabel(sortStat)}{" "}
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
                    ? "max-w-20 px-2 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)]"
                    : "max-w-28 px-3",
                )}
              >
                Team
              </th>
              <th scope="col" className="px-2.5 py-2.5">
                GP
              </th>
              {columns.map((stat) => (
                <th
                  key={stat}
                  data-stat-group={statGroup(stat)}
                  scope="col"
                  aria-sort={
                    sortStat === stat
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
                    aria-label={`Sort by ${formatStatLabel(stat)}`}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1 rounded px-1.5 font-semibold transition-colors hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500",
                      sortStat === stat && "text-slate-950",
                    )}
                  >
                    {formatStatLabel(stat)}
                    {sortStat === stat ? (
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
            {sortedRows.map(({ row, team }, index) => {
              const record = `${row.teamW ?? 0}-${row.teamL ?? 0}${
                selectedSeason?.usesLegacyTies ? `-${row.teamT ?? 0}` : ""
              }`;
              const href =
                team.ownerId && selectedSeasonId
                  ? `/lockerroom?view=roster&owner=${encodeURIComponent(team.ownerId)}&season=${encodeURIComponent(selectedSeasonId)}`
                  : null;
              return (
                <tr
                  key={team.id}
                  className="group bg-white hover:bg-slate-50/90"
                >
                  <td className="px-2.5 py-2 text-center text-xs font-semibold text-slate-400">
                    {index + 1}
                  </td>
                  <th
                    scope="row"
                    title={team.name ?? undefined}
                    className={cn(
                      "sticky left-0 z-10 bg-white py-2 text-left font-normal transition-[max-width,padding] duration-150 group-hover:bg-slate-50/90 motion-reduce:transition-none",
                      scrolledX
                        ? "max-w-20 px-2 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.12)]"
                        : "max-w-28 px-3",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      {team.logoUrl ? (
                        <Image
                          src={team.logoUrl}
                          alt=""
                          width={scrolledX ? 18 : 22}
                          height={scrolledX ? 18 : 22}
                          className={cn(
                            "shrink-0 object-contain",
                            scrolledX ? "h-4.5 w-4.5" : "h-5.5 w-5.5",
                          )}
                        />
                      ) : null}
                      <div className="min-w-0">
                        {href ? (
                          <Link
                            href={href}
                            className="block truncate font-bold tracking-wide text-slate-900 hover:underline"
                          >
                            {team.abbr?.trim() ? team.abbr : team.name}
                          </Link>
                        ) : (
                          <span className="block truncate font-bold tracking-wide text-slate-900">
                            {team.abbr?.trim() ? team.abbr : team.name}
                          </span>
                        )}
                        {!scrolledX ? (
                          <span className="block text-[11px] text-slate-500">
                            {record}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </th>
                  <td className="px-2.5 py-2 font-mono text-slate-500">
                    {row.GP}
                  </td>
                  {columns.map((stat) => {
                    const value = Number(row[stat]);
                    return (
                      <td
                        key={stat}
                        data-stat-group={statGroup(stat)}
                        className={cn(
                          "px-2.5 py-2 font-mono",
                          sortStat === stat
                            ? "bg-slate-50/90 font-bold text-slate-950"
                            : "text-slate-600",
                        )}
                      >
                        {Number.isFinite(value)
                          ? formatGSHLLeaderValue(stat, value)
                          : "—"}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {sortedRows.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            No recorded GSHL team stats yet for this season.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function GSHLLeaders({ mode }: GSHLLeadersProps) {
  return mode === "teams" ? (
    <GSHLTeamLeadersTable />
  ) : (
    <GSHLPlayerLeadersTable />
  );
}
