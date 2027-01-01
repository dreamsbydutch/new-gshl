"use client";

import { formatRecordedWins as war } from "../../lib/utils/domain/nhl-war";
import { statGroup } from "@gshl-utils/features/stat-sections";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useState } from "react";
import dynamic from "next/dynamic";
import { Button, ErrorBoundary } from "@gshl-ui";
import { formatNhlSeasonSpan as season } from "@gshl-utils";
import { useNhlPlayerWarRankings } from "../../hooks/features/useNhlPlayerWarRankings";

const ProjectedTalent = dynamic(
  () =>
    import("./NhlProjectedTalentRankings").then(
      (m) => m.NhlProjectedTalentRankings,
    ),
  { loading: () => <p role="status">Loading talent model…</p> },
);

const HockeyRatings = dynamic(
  () => import("./NhlHockeyRatings").then((m) => m.NhlHockeyRatings),
  { loading: () => <p role="status">Loading hockey ratings…</p> },
);

export function NhlPlayerWarRankings() {
  const [basis, setBasis] = useState<"hockey" | "recorded" | "talent">(
    "hockey",
  );
  return (
    <ErrorBoundary
      fallback={(_error, reset) => (
        <div role="alert" className="rounded-xl border p-6">
          <p>
            Player ratings could not load. Check your connection and try again.
          </p>
          <Button className="mt-3" onClick={reset}>
            Try again
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <div
          role="group"
          aria-label="Player rating basis"
          className="flex flex-wrap gap-2"
        >
          <Button
            variant={basis === "hockey" ? "default" : "outline"}
            aria-pressed={basis === "hockey"}
            onClick={() => setBasis("hockey")}
          >
            Hockey ratings
          </Button>
          <Button
            variant={basis === "recorded" ? "default" : "outline"}
            aria-pressed={basis === "recorded"}
            onClick={() => setBasis("recorded")}
          >
            Recorded contribution
          </Button>
          <Button
            variant={basis === "talent" ? "default" : "outline"}
            aria-pressed={basis === "talent"}
            onClick={() => setBasis("talent")}
          >
            Projected talent
          </Button>
        </div>
        {basis === "hockey" && <HockeyRatings />}
        {basis === "recorded" && <PlayerWarTable />}
        {basis === "talent" && <ProjectedTalent />}
      </div>
    </ErrorBoundary>
  );
}

function PlayerWarTable() {
  const view = useNhlPlayerWarRankings();
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Recorded NHL player WAR</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Forwards, defensemen and goalies share one wins scale for 2008-09
          through 2026-27. Goalies are rated on quality: goals saved above the
          average goalie, counted more fully as ice time grows, plus the value
          of their minutes over a reserve goalie. Other seasons keep their
          original ratings. Unrated players remain blank.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Season</span>
          <select
            className="rounded border bg-background px-3 py-2"
            value={view.selected?.seasonStartYear ?? ""}
            onChange={(event) => view.changeYear(Number(event.target.value))}
            disabled={!view.seasons?.length}
          >
            {!view.seasons?.length && (
              <option value="">No seasons available</option>
            )}
            {view.seasons?.map((row) => (
              <option key={row.id} value={row.seasonStartYear}>
                {season(row.seasonStartYear)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Position</span>
          <select
            className="rounded border bg-background px-3 py-2"
            value={view.position}
            onChange={(event) => view.changePosition(event.target.value)}
          >
            <option value="all">All positions</option>
            <option value="F">Forwards</option>
            <option value="D">Defensemen</option>
            <option value="G">Goalies</option>
          </select>
        </label>
        <label className="min-w-0 flex-1 text-sm">
          <span className="mb-1 block font-medium">Find a player or team</span>
          <input
            className="w-full rounded border bg-background px-3 py-2"
            value={view.search}
            onChange={(event) => view.changeSearch(event.target.value)}
            placeholder="Player name or NHL team"
            type="search"
          />
        </label>
      </div>
      {view.isLoading ? (
        <p role="status" className="rounded-xl border p-6">
          Loading player ratings…
        </p>
      ) : (
        <>
          {view.through && (
            <p className="text-sm text-muted-foreground">
              Ranked players through {view.through}. WAR/82 is available after
              the season.
            </p>
          )}
          {!view.through &&
            view.population &&
            !view.population.populationComplete && (
              <p className="text-sm text-muted-foreground">
                This season’s coverage is incomplete. Available ratings are
                shown; missing ratings are not treated as zero.
              </p>
            )}
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full whitespace-nowrap text-sm">
              <caption className="sr-only">
                {view.selected ? season(view.selected.seasonStartYear) : "NHL"}{" "}
                player contribution ranked by total WAR
              </caption>
              <thead className="bg-muted">
                <tr>
                  {[
                    "Rank",
                    "Player",
                    "Pos",
                    "Team",
                    "GP",
                    "WAR",
                    "Observed WAR/60",
                    "WAR/82",
                  ].map((label) => (
                    <th
                      data-stat-group={
                        label.includes("WAR") ? "rating" : statGroup(label)
                      }
                      key={label}
                      scope="col"
                      className="px-4 py-3 text-left"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <tr key={row.playerId} className="border-t">
                    <td className="px-4 py-3 tabular-nums">
                      {row.rank ?? "—"}
                    </td>
                    <th scope="row" className="px-4 py-3 text-left font-medium">
                      <PlayerProfileTrigger
                        {...(row.playerId.startsWith("nhl:")
                          ? { nhlId: Number(row.playerId.slice(4)) }
                          : { playerId: row.playerId })}
                        name={row.name}
                      />
                    </th>
                    <td className="px-4 py-3">{row.position}</td>
                    <td className="px-4 py-3">
                      {row.teams.join(" / ") || "—"}
                    </td>
                    <td
                      data-stat-group="usage"
                      className="px-4 py-3 tabular-nums"
                    >
                      {row.games}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-4 py-3 font-semibold tabular-nums"
                    >
                      {war(row.winsAboveReplacement)}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-4 py-3 tabular-nums"
                    >
                      {war(row.war60, 4)}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-4 py-3 tabular-nums"
                    >
                      {war(row.war82)}
                    </td>
                  </tr>
                ))}
                {!view.rows.length && (
                  <tr>
                    <td
                      colSpan={8}
                      className="p-6 text-center text-muted-foreground"
                    >
                      No players match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {view.total.toLocaleString()} players · Page {view.page + 1} of{" "}
              {view.pageCount}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={view.page === 0}
                onClick={() => view.setPage(view.page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                disabled={view.page + 1 >= view.pageCount}
                onClick={() => view.setPage(view.page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            WAR/82 adjusts for the NHL season’s schedule length, not the
            player’s games played.
          </p>
        </>
      )}
    </section>
  );
}
