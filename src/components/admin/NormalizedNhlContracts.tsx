"use client";

import { formatHockeyRating as rating } from "../../lib/utils/domain/hockey-ratings";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { Fragment } from "react";
import { useNormalizedNhlContracts } from "../../hooks/features/useNormalizedNhlContracts";
import { Button, ErrorBoundary } from "@gshl-ui";
import {
  formatNhlSeasonSpan as season,
  formatUsdDollars as dollars,
} from "@gshl-utils";
import { NhlExplorerError } from "../nhl/NhlExplorerError";

const percent = (value: number | null) =>
  value === null ? "—" : `${(value * 100).toFixed(2)}%`;

export function NormalizedNhlContracts({
  readOnly = false,
}: {
  readOnly?: boolean;
}) {
  return (
    <ErrorBoundary
      fallbackMessage="Unknown NHL contract error"
      fallback={(error, reset) => (
        <NhlExplorerError error={error} reset={reset} />
      )}
    >
      <ContractRankings readOnly={readOnly} />
    </ErrorBoundary>
  );
}

function ContractRankings({ readOnly }: { readOnly: boolean }) {
  const view = useNormalizedNhlContracts();
  return (
    <section className="mx-auto max-w-7xl space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Contracts</h2>
        {view.ratingsFailed ? (
          <div role="alert" className="mt-2 text-sm text-red-600">
            <p>Hockey ratings could not load.</p>
            <Button
              className="mt-2"
              variant="outline"
              onClick={view.retryRatings}
            >
              Try again
            </Button>
          </div>
        ) : null}
        {view.ratingsLoading ? (
          <p role="status" className="mt-2 text-sm">
            Loading hockey ratings…
          </p>
        ) : null}
      </div>

      {!readOnly && (
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-semibold">
            Season salary caps
          </summary>
          <p className="my-3 text-sm text-muted-foreground">
            Enter team salary caps in USD. Future values are editable estimates.
          </p>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="p-2 text-left">Season</th>
                  <th className="p-2 text-left">Team salary cap (USD)</th>
                </tr>
              </thead>
              <tbody>
                {view.years.map((year) => (
                  <tr key={year} className="border-t">
                    <td className="p-2">{season(year)}</td>
                    <td className="p-2">
                      <input
                        aria-label={`${season(year)} team salary cap in dollars`}
                        inputMode="decimal"
                        className="w-full max-w-xs rounded border bg-white px-3 py-2 text-gray-900"
                        placeholder="Enter season cap"
                        value={
                          view.capDrafts[year] ??
                          (view.caps[year] === undefined
                            ? ""
                            : String(view.caps[year]))
                        }
                        disabled={view.savingCaps}
                        onChange={(event) =>
                          view.changeCap(year, event.target.value)
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            className="mt-3"
            disabled={view.savingCaps || !Object.keys(view.capDrafts).length}
            onClick={view.saveCaps}
          >
            {view.savingCaps ? "Saving…" : "Save salary caps"}
          </Button>
          {view.capError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {view.capError}
            </p>
          ) : null}
          {view.capSaved ? (
            <p role="status" className="mt-2 text-sm text-green-700">
              Salary caps saved. Rankings updated.
            </p>
          ) : null}
        </details>
      )}

      {view.isLoading ? (
        <p role="status" className="rounded-lg border p-6">
          Loading all contracts before ranking… {view.loaded.toLocaleString()}{" "}
          loaded.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium">Rank contracts by</span>
              <select
                className="rounded border bg-white px-3 py-2 text-gray-900"
                value={view.sortBy}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    value === "salary" ||
                    value === "season" ||
                    value === "talent"
                  )
                    view.setSortBy(value);
                }}
              >
                <option value="salary">Normalized NHL salary</option>
                <option value="season">Average Hockey Season</option>
                <option value="talent">Hockey Talent now</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">
                Search player or contract year
              </span>
              <input
                className="w-full rounded border px-3 py-2 sm:w-80"
                value={view.search}
                onChange={(event) => view.setSearch(event.target.value)}
                placeholder="Player name or year"
              />
            </label>
            <p className="text-sm text-muted-foreground">
              {view.total.toLocaleString()} contracts ·{" "}
              {view.rankedCount.toLocaleString()} ranked ·{" "}
              {(view.total - view.rankedCount).toLocaleString()} need data or
              review
            </p>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-[11px] leading-tight sm:text-xs">
              <caption className="sr-only">
                NHL contracts ranked by{" "}
                {view.sortBy === "salary"
                  ? "normalized salary"
                  : view.sortBy === "season"
                    ? "average Hockey Season"
                    : "Hockey Talent now"}
                , highest first
              </caption>
              <thead className="bg-gray-100 text-left">
                <tr>
                  <th scope="col" className="px-1.5 py-1.5">
                    Rank
                  </th>
                  <th scope="col" className="px-1.5 py-1.5">
                    Player
                  </th>
                  <th
                    data-stat-group="usage"
                    scope="col"
                    className="px-1.5 py-1.5"
                  >
                    Seasons
                  </th>
                  <th
                    data-stat-group="usage"
                    scope="col"
                    className="px-1.5 py-1.5"
                  >
                    Years
                  </th>
                  <th scope="col" className="px-1.5 py-1.5 text-right">
                    AAV
                  </th>
                  <th
                    scope="col"
                    aria-sort={
                      view.sortBy === "salary" ? "descending" : undefined
                    }
                    className="px-1.5 py-1.5 text-right"
                  >
                    Normalized AAV {view.sortBy === "salary" ? "↓" : ""}
                    <br />
                    <span className="font-normal">At a $100M cap</span>
                  </th>
                  <th
                    data-stat-group="rating"
                    scope="col"
                    aria-sort={
                      view.sortBy === "season" ? "descending" : undefined
                    }
                    className="px-1.5 py-1.5 text-right"
                  >
                    Hockey Season {view.sortBy === "season" ? "↓" : ""}
                    <br />
                    <span className="font-normal">
                      Average per completed year
                    </span>
                  </th>
                  <th
                    data-stat-group="rating"
                    scope="col"
                    aria-sort={
                      view.sortBy === "talent" ? "descending" : undefined
                    }
                    className="px-1.5 py-1.5 text-right"
                  >
                    Hockey Talent {view.sortBy === "talent" ? "↓" : ""}
                    <br />
                    <span className="font-normal">Now, if still signed</span>
                  </th>
                  <th scope="col" className="px-1.5 py-1.5 text-right">
                    Avg. cap share
                  </th>
                  <th scope="col" className="px-1.5 py-1.5">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <Fragment key={row.id}>
                    <tr className="border-t align-middle">
                      <td className="px-1.5 py-1.5 tabular-nums">
                        {row.rank ?? "—"}
                      </td>
                      <th
                        scope="row"
                        className="whitespace-nowrap px-1.5 py-1.5 text-left font-medium"
                      >
                        <PlayerProfileTrigger
                          playerId={row.playerId}
                          name={row.playerName}
                        />
                        <span className="ml-1 text-[10px] text-muted-foreground">
                          {row.position}
                        </span>
                      </th>
                      <td
                        data-stat-group="usage"
                        className="whitespace-nowrap px-1.5 py-1.5"
                      >
                        {season(row.startSeasonStartYear)} to{" "}
                        {season(row.expirySeasonStartYear)}
                      </td>
                      <td data-stat-group="usage" className="px-1.5 py-1.5">
                        {row.length}
                      </td>
                      <td className="px-1.5 py-1.5 text-right tabular-nums">
                        {dollars(row.nominalAav)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right font-semibold tabular-nums">
                        {dollars(row.normalizedAav)}
                      </td>
                      <td
                        data-stat-group="rating"
                        className="px-1.5 py-1.5 text-right font-semibold tabular-nums"
                      >
                        {rating(row.season)}
                      </td>
                      <td
                        data-stat-group="rating"
                        className="px-1.5 py-1.5 text-right font-semibold tabular-nums"
                      >
                        {rating(row.talent)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right tabular-nums">
                        {percent(row.averageCapShare)}
                      </td>
                      <td className="px-1.5 py-1.5">
                        <button
                          className="inline-flex min-h-6 items-center whitespace-nowrap text-blue-700 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                          aria-expanded={view.expandedId === row.id}
                          aria-controls={`contract-${row.id}`}
                          onClick={() =>
                            view.setExpandedId(
                              view.expandedId === row.id ? null : row.id,
                            )
                          }
                        >
                          {view.expandedId === row.id
                            ? "Hide seasons"
                            : "View seasons"}
                        </button>
                      </td>
                    </tr>
                    {view.expandedId === row.id ? (
                      <tr
                        id={`contract-${row.id}`}
                        className="border-t bg-gray-50"
                      >
                        <td colSpan={10} className="p-4">
                          <p className="mb-2 font-medium">
                            <PlayerProfileTrigger
                              playerId={row.playerId}
                              name={row.playerName}
                            />{" "}
                            · signed{" "}
                            {new Date(row.signingDate)
                              .toISOString()
                              .slice(0, 10)}
                          </p>
                          {row.hockey?.completed ? (
                            <p className="mb-5 text-sm text-muted-foreground">
                              {row.hockey.covered} of {row.hockey.completed}{" "}
                              completed seasons rated.
                              {row.hockey.covered < row.hockey.completed
                                ? " Ratings start in 2016–17, and the average needs every completed season."
                                : " A season without an NHL game counts as no value."}
                            </p>
                          ) : null}
                          <ContractSeasonTable row={row} />
                          <p className="mt-3 text-sm">
                            {row.normalizedAav === null
                              ? "A full-contract average is unavailable until every required season has a cap and salary, and the contract term is consistent."
                              : `Sum of normalized seasons ÷ ${row.length} years = ${dollars(row.normalizedAav)} normalized AAV. Rounding is for display only.`}
                          </p>
                          {row.normalizedAav === null ? (
                            <p className="mt-1 text-sm text-amber-700">
                              {row.termNeedsReview
                                ? "Term needs review"
                                : row.missingCapYears.length
                                  ? `Missing caps: ${row.missingCapYears.map(season).join(", ")}`
                                  : "Missing season cap hits"}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {!view.rows.length ? (
              <p className="p-6 text-sm">
                {view.total
                  ? "No contracts match your search."
                  : "No NHL contract history has been imported yet."}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <Button
              variant="outline"
              disabled={view.page === 0}
              onClick={() => view.setPage(view.page - 1)}
            >
              Previous
            </Button>
            <span>
              Page {view.page + 1} of {view.pageCount} ·{" "}
              {view.resultCount.toLocaleString()} results
            </span>
            <Button
              variant="outline"
              disabled={view.page + 1 >= view.pageCount}
              onClick={() => view.setPage(view.page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Historical hockey data:{" "}
        <a href="https://www.nhl.com/stats/" className="underline">
          NHL public reports
        </a>{" "}
        and{" "}
        <a href="https://moneypuck.com/data.htm" className="underline">
          MoneyPuck.com
        </a>
        .
      </p>
    </section>
  );
}

function ContractSeasonTable({
  row,
}: {
  row: ReturnType<typeof useNormalizedNhlContracts>["rows"][number];
}) {
  const ratings = new Map(
    row.hockey?.seasons.map((year) => [year.seasonStartYear, year]),
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">
          Season salary and Hockey Season for {row.playerName}
        </caption>
        <thead>
          <tr className="text-left">
            <th scope="col" className="whitespace-nowrap p-2">
              Season
            </th>
            <th
              data-stat-group="rating"
              scope="col"
              className="whitespace-nowrap p-2"
            >
              Hockey Season
            </th>
            <th scope="col" className="whitespace-nowrap p-2">
              Cap hit / AAV
            </th>
            <th scope="col" className="whitespace-nowrap p-2">
              Team cap
            </th>
            <th scope="col" className="whitespace-nowrap p-2">
              Cap share
            </th>
            <th scope="col" className="whitespace-nowrap p-2">
              At $100M cap
            </th>
          </tr>
        </thead>
        <tbody>
          {row.breakdown.map((year) => {
            const hockey = ratings.get(year.seasonStartYear);
            return (
              <tr key={year.seasonStartYear} className="border-t">
                <th
                  scope="row"
                  className="whitespace-nowrap p-2 text-left font-normal"
                >
                  {season(year.seasonStartYear)}
                </th>
                <td data-stat-group="rating" className="whitespace-nowrap p-2">
                  {rating(hockey?.rating)}
                  {hockey?.state === "no-games" ? " (no NHL games)" : ""}
                  {hockey?.state === "in-progress" && hockey.rating !== null
                    ? " so far"
                    : ""}
                </td>
                <td className="whitespace-nowrap p-2">
                  {dollars(year.capHit)}
                </td>
                <td className="whitespace-nowrap p-2">
                  {dollars(year.salaryCap)}
                </td>
                <td className="p-2">{percent(year.capShare)}</td>
                <td className="whitespace-nowrap p-2">
                  {dollars(year.normalizedSalary)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
