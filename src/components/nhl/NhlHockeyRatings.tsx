"use client";

import { RATING_NAMES } from "@gshl-utils/domain/rating-names";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { Button, ErrorBoundary } from "@gshl-ui";
import { formatNhlSeasonSpan } from "@gshl-utils";
import { statGroup } from "@gshl-utils/features/stat-sections";
import { useHockeyRatingsTable } from "../../hooks/features/useHockeyRatingsTable";
import { formatHockeyRating as rating } from "../../lib/utils/domain/hockey-ratings";

const seasonName = (year: number) => formatNhlSeasonSpan(year - 1);

const fantasyColumns = ["overall", "contractValue"] as const;
const orderings = {
  talent: RATING_NAMES.hockeyTalent.label,
  season: RATING_NAMES.hockeySeason.label,
  overall: RATING_NAMES.overall.label,
  contractValue: RATING_NAMES.contractValue.label,
} as const;

export function NhlHockeyRatings() {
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
      <HockeyRatingsTable />
    </ErrorBoundary>
  );
}

function HockeyRatingsTable() {
  const view = useHockeyRatingsTable();
  const columns = [
    ["Rank"],
    ["Player"],
    ...(view.isCurrent ? [[orderings.talent, "rating"]] : []),
    [orderings.season, "rating"],
    ...(view.isCurrent
      ? fantasyColumns.map((key) => [orderings[key], "rating"])
      : []),
    ["Pos"],
    ["Team"],
    ["GP", statGroup("GP")],
    ["TOI/G", statGroup("TOI/G")],
  ];
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <div>
        <h2 className="text-2xl font-bold">NHL player ratings</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Hockey Talent is how good a player is now. It uses every game since
          2016–17, and each game counts a little less every day. Hockey Season
          is how good one season was, so missed games earn nothing. On both, 100
          is the usual best player in the league, 50 is an average regular, and
          nothing is capped. Neither uses fantasy scoring. Overall and Contract
          Value do: Overall is what a player gives a GSHL team right now, and
          Contract Value is the three-season forecast behind base salaries.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Season</span>
          <select
            className="rounded border bg-background px-3 py-2"
            value={view.season ?? ""}
            onChange={(event) => view.changeSeason(Number(event.target.value))}
          >
            {view.season === null && <option value="">This season</option>}
            {view.seasons.map((year) => (
              <option key={year} value={year}>
                {seasonName(year)}
              </option>
            ))}
          </select>
        </label>
        {view.isCurrent && (
          <label className="text-sm">
            <span className="mb-1 block font-medium">Rank by</span>
            <select
              className="rounded border bg-background px-3 py-2"
              value={view.by}
              onChange={(event) =>
                view.changeOrdering(
                  event.target.value as keyof typeof orderings,
                )
              }
            >
              {Object.entries(orderings).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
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
      {view.failed ? (
        <div role="alert" className="rounded-xl border p-6">
          <p>These ratings could not load. Please try again.</p>
          <Button className="mt-3" variant="outline" onClick={view.retry}>
            Try again
          </Button>
        </div>
      ) : view.isLoading ? (
        <p role="status" className="rounded-xl border p-6">
          Loading player ratings…
        </p>
      ) : (
        <>
          {view.through && (
            <p className="text-sm text-muted-foreground">
              Games through {view.through}. This season is rated at its pace so
              far.
              {view.outOfDate && " Newer ratings could not load."}
            </p>
          )}
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full whitespace-nowrap text-sm">
              <caption className="sr-only">
                {view.season ? seasonName(view.season) : "NHL"} players ranked
                by {orderings[view.by]}
              </caption>
              <thead className="bg-muted">
                <tr>
                  {columns.map(([label, group]) => (
                    <th
                      key={label}
                      scope="col"
                      data-stat-group={group}
                      className="px-2 py-3 text-left sm:px-4"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <tr key={row.nhlPlayerId} className="border-t">
                    <td className="px-2 py-3 tabular-nums sm:px-4">
                      {row[view.by]?.rank ?? "—"}
                    </td>
                    <th
                      scope="row"
                      className="px-2 py-3 text-left font-medium sm:px-4"
                    >
                      <PlayerProfileTrigger
                        nhlId={row.nhlPlayerId}
                        name={row.name}
                      />
                    </th>
                    {view.isCurrent && (
                      <td
                        data-stat-group="rating"
                        className={`px-2 py-3 tabular-nums sm:px-4 ${view.by === "talent" ? "font-semibold" : ""}`}
                      >
                        {rating(row.talent?.rating)}
                      </td>
                    )}
                    <td
                      data-stat-group="rating"
                      className={`px-2 py-3 tabular-nums sm:px-4 ${view.by === "season" ? "font-semibold" : ""}`}
                    >
                      {rating(row.season?.rating)}
                    </td>
                    {view.isCurrent &&
                      fantasyColumns.map((key) => (
                        <td
                          key={key}
                          data-stat-group="rating"
                          className={`px-2 py-3 tabular-nums sm:px-4 ${view.by === key ? "font-semibold" : ""}`}
                        >
                          {view.fantasyLoading
                            ? "…"
                            : (row[key]?.rating.toFixed(2) ?? "—")}
                        </td>
                      ))}
                    <td className="px-2 py-3 sm:px-4">{row.position}</td>
                    <td className="px-2 py-3 sm:px-4">
                      {row.teams.join(" / ") || "—"}
                    </td>
                    <td
                      data-stat-group="usage"
                      className="px-2 py-3 tabular-nums sm:px-4"
                    >
                      {row.games}
                    </td>
                    <td
                      data-stat-group="time"
                      className="px-2 py-3 tabular-nums sm:px-4"
                    >
                      {row.minutesPerGame?.toFixed(1) ?? "—"}
                    </td>
                  </tr>
                ))}
                {!view.rows.length && (
                  <tr>
                    <td
                      colSpan={columns.length}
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
            Ranks cover all positions before filtering. Hockey ratings usually
            land within 5 to 10 points, so small gaps mean little.
          </p>
        </>
      )}
    </section>
  );
}
