"use client";

import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type { MatchupRecords } from "@gshl-lib/types/performance-records";
import { PerformanceRecordBadge } from "./PerformanceRecordBadge";
import { NHLLogoList } from "@gshl-components/player/NHLLogoList";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { useMatchupPlayerTable } from "@gshl-hooks/features/useMatchupPlayerTable";
import { useInjuryReport } from "@gshl-hooks/main/useInjuryReport";
import {
  columnsForMatchupPosition,
  getPlayerTodayGames,
  matchupPlayerInjuryDesignation,
  sortMatchupPlayersByInjury,
} from "@gshl-utils/features/matchup-details";
import { nhlGameStatus } from "@gshl-utils/features/nhl";
import { TableViewport } from "@gshl-ui";
import type {
  MatchupDetailsNhlTeam,
  MatchupDetailsMatchup,
  MatchupDetailsWeek,
  MatchupDetailsTeam,
  PlayerStatRow,
  PlayerStatColumn,
  MatchupPlayerDayRow,
  MatchupPlayerWeekRow,
} from "@gshl-types";
import {
  hasMatchupPlayerContribution,
  playerActivity,
} from "@gshl-utils/features/matchup-activity";
import {
  abbreviatePlayerName,
  findNhlTeamByAbbreviation,
  formatMatchupPlayerName,
  getPlayerNhlAbbreviations,
  renderPlayerStatCell,
} from "@gshl-utils";
import { MatchupRankBadge } from "./MatchupRankBadge";
import { ChevronDown } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { groupMatchupPlayers } from "@gshl-utils/features/matchup-roster";

function playerTableValue(player: PlayerStatRow, key: PlayerStatColumn["key"]) {
  const value = renderPlayerStatCell(player, key);
  return value === "-" ? "" : value;
}

function periodControlClass(selected: boolean) {
  return `min-h-10 rounded-md border border-slate-300 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selected ? "bg-slate-900 text-white" : "bg-white text-slate-700"}`;
}

export function PlayerStatsTable({
  matchup,
  week,
  team,
  nhlTeams,
  players,
  playerDays = [],
  opponentDays,
  records = null,
  headline,
  seasonCategories,
  currentRoster,
}: {
  matchup: MatchupDetailsMatchup;
  week: MatchupDetailsWeek | null;
  team: MatchupDetailsTeam | null;
  nhlTeams: MatchupDetailsNhlTeam[];
  players: MatchupPlayerWeekRow[];
  opponentDays?: MatchupPlayerDayRow[];
  playerDays?: MatchupPlayerDayRow[];
  records?: MatchupRecords | null;
  headline?: string;
  seasonCategories?: readonly string[];
  currentRoster?: PlayerStatRow[];
}) {
  const table = useMatchupPlayerTable({
    matchup,
    week,
    players,
    playerDays,
    opponentDays,
    categories: seasonCategories,
    currentRoster,
  });
  const injuryReport = useInjuryReport();
  const injuries =
    table.view === "day" ? [] : (injuryReport.data?.injuries ?? []);
  const currentDailySlots = new Map(
    playerDays
      .filter((player) => player.date === table.date)
      .map((player) => [player.id, player.dailyPos]),
  );
  const playersByInjury = sortMatchupPlayersByInjury(
    table.players.map((player) => ({
      ...player,
      dailyPos: player.dailyPos ?? currentDailySlots.get(player.id),
    })),
    injuries,
  );
  const groups = groupMatchupPlayers(
    playersByInjury,
    table.isActive ? table.roster : playersByInjury,
    (player) => Boolean(matchupPlayerInjuryDesignation(player, injuries)),
    table.view !== "week",
  );
  const { schedule, isActive, columns } = table;
  const getColumnClassName = (
    columnKey: string,
    columnClassName?: string,
    isHeader = false,
  ) => {
    const classes = [
      "whitespace-nowrap",
      isHeader
        ? "h-8 p-0 text-[10px] font-semibold uppercase text-slate-500 sm:text-xs"
        : "px-0.5 text-xs tabular-nums text-slate-700 sm:px-1 sm:text-sm",
      !isHeader && columnKey !== "today" ? "py-1.5" : "",
      columnKey === "player" ? "" : (columnClassName ?? ""),
    ];

    if (columnKey === "player") {
      classes.push(
        `sticky left-0 w-28 min-w-28 max-w-28 overflow-hidden border-r border-slate-200 text-left sm:w-36 sm:min-w-36 sm:max-w-36 ${
          isHeader ? "z-30 bg-slate-50" : "z-20 bg-inherit"
        }`,
      );
    }

    if (
      columnKey !== "player" &&
      columnKey !== "date" &&
      columnKey !== "opp" &&
      columnKey !== "score"
    ) {
      classes.push("text-center");
    }

    return classes.join(" ");
  };

  const renderNhlTeamCell = (player: PlayerStatRow) => {
    const playerNhlTeams = getPlayerNhlAbbreviations(player.nhlTeam)
      .map((abbreviation) => findNhlTeamByAbbreviation(nhlTeams, abbreviation))
      .filter((nhlTeam): nhlTeam is MatchupDetailsNhlTeam => Boolean(nhlTeam));

    return (
      <NHLLogoList
        teams={playerNhlTeams}
        size={playerNhlTeams.length > 1 ? 14 : 16}
      />
    );
  };

  const teamName = team?.name ?? "Unknown Team";
  const sectionLabel =
    headline ??
    (table.view === "today"
      ? "Today's player statistics"
      : table.view === "day"
        ? "Daily player statistics"
        : "Full week player statistics");

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm sm:rounded-2xl">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-3 sm:px-4 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          {team?.logoUrl ? (
            <MatchupRankBadge teamId={team.id}>
              <Image
                src={team.logoUrl}
                alt=""
                width={36}
                height={36}
                className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
              />
            </MatchupRankBadge>
          ) : (
            <div
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-600 sm:h-9 sm:w-9 sm:text-xs"
            >
              {team?.abbr?.slice(0, 3) ?? "?"}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="truncate font-oswald text-xl text-slate-900 sm:text-2xl">
              {teamName}
            </h2>
            <div className="text-xs uppercase tracking-[0.14em] text-slate-500 sm:tracking-[0.18em]">
              {sectionLabel}
            </div>
          </div>
        </div>
        <div className="shrink-0 text-xs uppercase tracking-[0.14em] text-slate-500 sm:tracking-[0.18em]">
          {table.players.length}{" "}
          {table.players.length === 1 ? "Player" : "Players"}
        </div>
      </div>

      <div className="border-b border-slate-200 px-3 py-2 sm:px-4">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label="Player statistics period"
        >
          {(["week", "today"] as const)
            .filter((view) => view === "week" || table.includesToday)
            .map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={table.view === view}
                onClick={() => table.setView(view)}
                className={periodControlClass(table.view === view)}
              >
                {view === "today" ? "Today" : "Full week"}
              </button>
            ))}
          {table.dates.length > 0 && (
            <label className="relative inline-flex">
              <select
                aria-label="Choose matchup day"
                className={
                  periodControlClass(table.view === "day") +
                  " cursor-pointer appearance-none pr-8"
                }
                value={table.view === "day" ? table.date : ""}
                onChange={(event) => table.setView(event.target.value)}
              >
                <option value="" disabled>
                  Choose day
                </option>
                {table.dates.map((date) => (
                  <option key={date} value={date}>
                    {new Intl.DateTimeFormat("en-CA", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(date + "T12:00:00Z"))}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className={
                  "pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 " +
                  (table.view === "day" ? "text-white" : "text-slate-600")
                }
              />
            </label>
          )}
        </div>
      </div>
      {table.view === "today" ? (
        <p className="border-b border-slate-200 px-3 py-2 text-xs text-slate-500 sm:px-4">
          {schedule.selectedDay?.dateLabel} · Day stats include bench
          performances; only starting slots count toward team totals.
          {!table.hasToday
            ? " No player stats recorded for today in this matchup."
            : ""}
        </p>
      ) : null}

      {isActive && table.view !== "day" && schedule.error ? (
        <p role="alert" className="px-3 py-2 text-xs text-slate-600 sm:px-4">
          {schedule.error}{" "}
          <button
            type="button"
            onClick={schedule.retry}
            className="inline-flex min-h-11 items-center rounded underline focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Retry today&apos;s games
          </button>
        </p>
      ) : null}
      {(["Skaters", "Goalies"] as const).map((label) => {
        const goalie = label === "Goalies";
        const positionGroups = groups
          .map((group) => ({
            ...group,
            players: group.players.filter(
              (player) =>
                (player.posGroup === "G" ||
                  player.nhlPos?.includes("G") === true ||
                  player.dailyPos === "G") === goalie,
            ),
          }))
          .filter((group) => group.players.length);
        const activeGroups = positionGroups.filter(
          (group) => group.label !== "Injured / inactive",
        );
        const injuredPlayers =
          positionGroups.find((group) => group.label === "Injured / inactive")
            ?.players ?? [];

        const tableColumns: (
          | PlayerStatColumn
          | { key: "today"; label: string; className?: string }
        )[] = groupStats(
          columnsForMatchupPosition(columns, goalie),
          (c) => c.key,
        );
        if (table.view === "today") {
          const rosterStart = tableColumns.findIndex(({ key }) => key === "MS");
          tableColumns.splice(rosterStart, 0, {
            key: "today",
            label: "Today's game",
          });
        }

        return (
          <div key={label}>
            <h3 className="border-b border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800">
              {label}
            </h3>
            <TableViewport
              ariaLabel={`${teamName} ${label} statistics`}
              scrollHint="Scroll to review every player statistic"
              viewportClassName="rounded-none border-0 focus-visible:ring-inset focus-visible:ring-offset-0"
            >
              <table className="w-max min-w-full border-collapse text-xs sm:text-sm">
                <caption className="sr-only">
                  {teamName} {label} statistics
                </caption>
                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200">
                    {tableColumns.map((column) => {
                      const sortable = column.key !== "today";
                      const isSorted = sortable && table.sort === column.key;
                      const direction =
                        table.sortDirection === "asc"
                          ? "ascending"
                          : "descending";
                      return (
                        <th
                          data-stat-group={statGroup(column.key)}
                          key={column.key}
                          scope="col"
                          aria-sort={isSorted ? direction : undefined}
                          className={getColumnClassName(
                            column.key,
                            column.className,
                            true,
                          )}
                        >
                          {sortable ? (
                            <button
                              type="button"
                              onClick={() => table.toggleSort(column.key)}
                              className="min-h-8 w-full rounded px-1 text-inherit [text-align:inherit] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                              title={`Sort by ${column.label}${isSorted ? `, currently ${direction}` : ""}`}
                            >
                              {column.label}
                            </button>
                          ) : (
                            column.label
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {positionGroups.length === 0 ? (
                    <tr>
                      <td
                        colSpan={tableColumns.length}
                        className="py-8 text-center text-sm text-slate-500"
                      >
                        No player stats available yet.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {activeGroups.map((group) => (
                        <Fragment key={group.label}>
                          {isActive || table.view === "day" ? (
                            <tr>
                              <th
                                scope="rowgroup"
                                className="sticky left-0 z-20 border-y-2 border-slate-300 bg-slate-100 px-3 py-1 text-left text-xs font-semibold text-slate-700"
                              >
                                {group.label}
                              </th>
                              <td
                                colSpan={tableColumns.length - 1}
                                className="border-y-2 border-slate-300 bg-slate-100"
                              />
                            </tr>
                          ) : null}
                          {group.players.map((player) => (
                            <tr
                              key={player.id}
                              className={`group border-b border-slate-200 transition-colors last:border-0 hover:bg-slate-100 ${isActive && table.view !== "day" && table.rosterIds.has(player.id) && playerActivity(player, schedule.games) === "live" ? "bg-emerald-50" : "odd:bg-white even:bg-slate-50"}`}
                            >
                              {tableColumns.map((column) => {
                                if (column.key === "today")
                                  return (
                                    <td
                                      data-stat-group="game"
                                      key="today"
                                      className={getColumnClassName("today")}
                                    >
                                      {schedule.isLoading ? (
                                        <span className="text-slate-400">
                                          Loading…
                                        </span>
                                      ) : !table.rosterIds.has(player.id) ? (
                                        <span className="text-[10px] text-slate-400">
                                          Off roster today
                                        </span>
                                      ) : !schedule.data ? (
                                        <span className="text-slate-400">
                                          Unavailable
                                        </span>
                                      ) : !schedule.data.published ? (
                                        <span className="text-slate-400">
                                          Not scheduled
                                        </span>
                                      ) : getPlayerTodayGames(
                                          player,
                                          schedule.games,
                                        ).length === 0 ? (
                                        <span className="sr-only">
                                          No game today
                                        </span>
                                      ) : (
                                        getPlayerTodayGames(
                                          player,
                                          schedule.games,
                                        ).map((game) => (
                                          <Link
                                            key={game.id}
                                            href={`/nhl/matchup/${game.id}`}
                                            prefetch={false}
                                            aria-label={`${formatMatchupPlayerName(player)}: ${game.awayTeam.abbrev} at ${game.homeTeam.abbrev}. ${nhlGameStatus(game)}. View NHL matchup.`}
                                            title={`${game.awayTeam.abbrev} at ${game.homeTeam.abbrev} · ${nhlGameStatus(game)}`}
                                            className="inline-grid grid-cols-[auto_auto_auto] items-center justify-center justify-items-center gap-x-0.5 rounded align-middle text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                          >
                                            <NHLLogo
                                              team={{
                                                name: game.awayTeam.abbrev,
                                                logoUrl: "",
                                              }}
                                              size={14}
                                              className="!mx-0 shrink-0"
                                            />
                                            <span
                                              aria-hidden="true"
                                              className="text-[9px] leading-none text-slate-400"
                                            >
                                              @
                                            </span>
                                            <NHLLogo
                                              team={{
                                                name: game.homeTeam.abbrev,
                                                logoUrl: "",
                                              }}
                                              size={14}
                                              className="!mx-0 shrink-0"
                                            />
                                            <span className="col-span-3 text-[10px] leading-3 text-slate-600">
                                              {nhlGameStatus(game)}
                                              {typeof game.awayTeam.score ===
                                                "number" &&
                                              typeof game.homeTeam.score ===
                                                "number"
                                                ? ` · ${game.awayTeam.score}–${game.homeTeam.score}`
                                                : ""}
                                            </span>
                                          </Link>
                                        ))
                                      )}
                                    </td>
                                  );
                                const cellClassName = [
                                  getColumnClassName(
                                    column.key,
                                    column.className,
                                  ),
                                  column.key === "player"
                                    ? "group-hover:bg-slate-100"
                                    : "",
                                ].join(" ");
                                const isTodayNonAppearance =
                                  table.view !== "week" &&
                                  !hasMatchupPlayerContribution(player);
                                const isPlayerIdentityColumn =
                                  column.key === "player" ||
                                  column.key === "pos" ||
                                  column.key === "dailyPos";
                                const content =
                                  ((table.view !== "week" &&
                                    (!table.hasToday ||
                                      isTodayNonAppearance)) ||
                                    (!table.rosterIds.has(player.id) &&
                                      !hasMatchupPlayerContribution(player))) &&
                                  !isPlayerIdentityColumn
                                    ? ""
                                    : playerTableValue(player, column.key);

                                return column.key === "player" ? (
                                  <th
                                    key={`${player.id}-${column.key}`}
                                    scope="row"
                                    className={cellClassName}
                                    aria-label={formatMatchupPlayerName(player)}
                                  >
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      {renderNhlTeamCell(player)}
                                      <span
                                        className="truncate"
                                        title={formatMatchupPlayerName(player)}
                                      >
                                        <PlayerProfileTrigger
                                          playerId={player.id}
                                          name={formatMatchupPlayerName(player)}
                                        >
                                          {abbreviatePlayerName(content)}
                                        </PlayerProfileTrigger>
                                      </span>
                                    </div>
                                  </th>
                                ) : (
                                  <td
                                    data-stat-group={statGroup(column.key)}
                                    key={`${player.id}-${column.key}`}
                                    className={cellClassName}
                                  >
                                    {content}
                                    {table.view === "week" &&
                                    content !== "" &&
                                    column.key !== "Rating" ? (
                                      <PerformanceRecordBadge
                                        records={records}
                                        entityId={
                                          (team?.id ?? "") + ":" + player.id
                                        }
                                        stat={column.key}
                                        value={content}
                                      />
                                    ) : null}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                      {injuredPlayers.length > 0 ? (
                        <tr className="border-y border-red-100 bg-red-50/70">
                          <td
                            colSpan={tableColumns.length}
                            className="px-3 py-1 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-red-700 sm:px-4 sm:text-xs"
                          >
                            Injured / inactive
                          </td>
                        </tr>
                      ) : null}
                      {injuredPlayers.map((player) => (
                        <tr
                          key={player.id}
                          className="group border-b border-red-100 bg-red-50 transition-colors hover:bg-red-50"
                        >
                          {tableColumns.map((column) => {
                            if (column.key === "today")
                              return (
                                <td
                                  data-stat-group="game"
                                  key="today"
                                  className={getColumnClassName("today")}
                                >
                                  <span className="text-[10px] text-red-600">
                                    Injured
                                  </span>
                                </td>
                              );
                            const cellClassName = [
                              getColumnClassName(column.key, column.className),
                              column.key === "player"
                                ? "group-hover:bg-red-50"
                                : "",
                            ].join(" ");
                            const isTodayNonAppearance =
                              table.view !== "week" &&
                              !hasMatchupPlayerContribution(player);
                            const isPlayerIdentityColumn =
                              column.key === "player" ||
                              column.key === "pos" ||
                              column.key === "dailyPos";
                            const content =
                              table.view !== "week" &&
                              (!table.hasToday || isTodayNonAppearance) &&
                              !isPlayerIdentityColumn
                                ? ""
                                : playerTableValue(player, column.key);
                            const designation = matchupPlayerInjuryDesignation(
                              player,
                              injuries,
                            );

                            return column.key === "player" ? (
                              <th
                                key={`${player.id}-${column.key}`}
                                scope="row"
                                className={cellClassName}
                                aria-label={formatMatchupPlayerName(player)}
                              >
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {renderNhlTeamCell(player)}
                                  <span
                                    className="truncate text-red-700"
                                    title={formatMatchupPlayerName(player)}
                                  >
                                    <PlayerProfileTrigger
                                      playerId={player.id}
                                      name={formatMatchupPlayerName(player)}
                                    >
                                      {abbreviatePlayerName(content)}
                                    </PlayerProfileTrigger>
                                  </span>
                                  {designation ? (
                                    <span className="inline-flex shrink-0 rounded bg-red-100 px-1 py-0.5 text-[10px] font-semibold leading-tight text-red-700">
                                      {designation}
                                    </span>
                                  ) : null}
                                </div>
                              </th>
                            ) : (
                              <td
                                data-stat-group={statGroup(column.key)}
                                key={`${player.id}-${column.key}`}
                                className={cellClassName}
                              >
                                {content}
                                {table.view === "week" &&
                                content !== "" &&
                                column.key !== "Rating" ? (
                                  <PerformanceRecordBadge
                                    records={records}
                                    entityId={
                                      (team?.id ?? "") + ":" + player.id
                                    }
                                    stat={column.key}
                                    value={content}
                                  />
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </TableViewport>
          </div>
        );
      })}
    </section>
  );
}
