"use client";
import { statGroup, groupStats } from "@gshl-utils/features/stat-sections";
import { Component, type ReactNode } from "react";
import { usePlayerGameRatings } from "@gshl-hooks/main/usePlayerStats";
import { usePlayerGameLog } from "@gshl-hooks/main/usePlayerGameLog";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
import type { Season } from "@gshl-types";
import { playerGameLogColumns } from "@gshl-utils/features/player-game-log";
export class GameLogBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div role="alert" className="text-sm text-slate-600">
        Game logs could not be loaded.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

export function PlayerGameLog({
  nhlApiId,
  playerId,
  goalie,
  seasons,
}: {
  playerId: string;
  nhlApiId?: string | null;
  goalie: boolean;
  seasons: readonly Pick<Season, "id" | "year" | "categories">[];
}) {
  const query = usePlayerGameLog(nhlApiId);
  const year = (query.data?.seasonId ?? 0) % 10000;
  const { ratings, error: ratingsError } = usePlayerGameRatings(
    playerId,
    seasons.find((s) => Number(s.year) === year)?.id,
  );
  if (query.isLoading) return <p role="status">Loading NHL game log…</p>;
  if (!query.data)
    return (
      <p role="status" className="text-sm text-slate-500">
        {query.error ? (
          <>
            NHL game logs are temporarily unavailable.{" "}
            <button type="button" className="underline" onClick={query.retry}>
              Try again
            </button>
          </>
        ) : (
          "No NHL game log is available for this player."
        )}
      </p>
    );
  const { seasonId, gameLog } = query.data;
  const columns = playerGameLogColumns(seasonId, seasons, goalie);
  const displayColumns = groupStats(
    [
      ...columns.filter(({ field }) => field !== "PM" && field !== "PIM"),
      { field: "TOI", label: "TOI" } as const,
      ...columns.filter(({ field }) => field === "PM" || field === "PIM"),
    ],
    (column) => column.field,
  );
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">
        Game log{" "}
        <span className="text-sm font-normal text-slate-500">
          {String(seasonId).slice(0, 4)}–{String(seasonId).slice(6)}
        </span>
      </h3>
      {ratingsError && (
        <p role="status" className="text-xs text-slate-500">
          Some game ratings are unavailable.
        </p>
      )}
      {query.error && (
        <p role="status" className="text-xs text-slate-500">
          {query.error}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right text-xs">
          <caption className="sr-only">NHL games, newest first</caption>
          <thead className="bg-slate-50">
            <tr>
              {[
                "Date",
                "Opponent",
                ...displayColumns.map((column) => column.label),
                "Rating",
              ].map((label) => (
                <th
                  data-stat-group={statGroup(label)}
                  scope="col"
                  key={label}
                  className="px-2 py-2"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gameLog.map((game) => {
              const [minutes, seconds] = (game.toi ?? "")
                .split(":")
                .map(Number);
              const duration = (minutes ?? 0) * 60 + (seconds ?? 0);
              const values = goalie
                ? [
                    game.decision === "W" ? 1 : game.decision ? 0 : null,
                    game.goalsAgainst,
                    game.goalsAgainst != null && duration > 0
                      ? (game.goalsAgainst * 3600) / duration
                      : null,
                    game.shotsAgainst != null && game.goalsAgainst != null
                      ? game.shotsAgainst - game.goalsAgainst
                      : null,
                    game.shotsAgainst,
                    game.savePctg,
                    game.shutouts,
                  ]
                : [
                    game.goals,
                    game.assists,
                    game.points,
                    game.plusMinus,
                    game.pim,
                    game.powerPlayPoints,
                    game.shots,
                    game.hits,
                    game.blockedShots,
                  ];
              return (
                <tr
                  key={game.gameId}
                  className={`border-t hover:bg-slate-50 ${game.didNotPlay ? "text-slate-600" : ""}`}
                  title={game.didNotPlay ? "Did not play" : undefined}
                >
                  <th scope="row" className="px-2 py-1.5 font-medium">
                    <time dateTime={game.gameDate}>
                      {new Date(
                        `${game.gameDate}T12:00:00Z`,
                      ).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      })}
                    </time>
                  </th>
                  <td className="px-2 py-1.5">
                    <span className="inline-flex items-center gap-1">
                      <span className="text-slate-400">
                        {game.homeRoadFlag === "R" ? "@" : "vs"}
                      </span>
                      <PlayerTeamLogo
                        size={22}
                        src={`https://assets.nhle.com/logos/nhl/svg/${game.opponentAbbrev}_light.svg`}
                        name={
                          game.opponentCommonName?.default ??
                          game.opponentAbbrev
                        }
                      />
                    </span>
                  </td>
                  {displayColumns.map((column) => (
                    <td
                      data-stat-group={statGroup(column.field)}
                      key={column.field}
                      className="px-2 py-1.5 tabular-nums"
                    >
                      {column.field === "TOI"
                        ? game.didNotPlay
                          ? "-"
                          : (game.toi ?? "-")
                        : formatPlayerProfileStat(
                            game.didNotPlay ? null : values[column.index],
                            column.precision ?? 0,
                          ).replace("—", "-")}
                    </td>
                  ))}
                  <td
                    data-stat-group="rating"
                    className="px-2 py-1.5 tabular-nums"
                  >
                    {formatPlayerProfileStat(
                      game.didNotPlay ? null : ratings.get(game.gameDate),
                      1,
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!gameLog.length && (
        <p className="text-sm text-slate-500">
          No NHL appearances recorded this season.
        </p>
      )}
      {!columns.length && (
        <p className="text-sm text-slate-500">
          Scoring categories are unavailable for this season.
        </p>
      )}
    </section>
  );
}
